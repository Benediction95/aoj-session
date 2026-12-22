//! 장치를 열고, 가이드 재생·녹음·지연 측정을 이끄는 쓰레드.
use crate::hub::{Cmd, Hub, Out};
use crate::reverb::Reverb;
use crate::rt::{self, analyze_latency, process_input, process_output, Guide, InState, OutState};
use crate::server::{TAG_AUDIO, TAG_VIDEO};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{BufferSize, FromSample, Sample, SampleFormat, SizedSample, StreamConfig, SupportedBufferSize};
use crossbeam_channel::{Receiver, RecvTimeoutError};
use ringbuf::traits::{Consumer, Split};
use ringbuf::{HeapCons, HeapRb};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering::*};
use std::sync::Arc;
use std::time::{Duration, Instant};

#[derive(Serialize, Deserialize, Clone)]
#[serde(default)]
struct Cfg {
    host: String,
    input: String,
    output: String,
    buffer: u32,
    in_mask: u64,
    out_pair: u32,
    monitor: u8, // 0 끄기, 1 리버브만, 2 원래 소리 + 리버브
    rv_kind: u8,
    rv_amt: f32,
    in_gain: f32,
    out_gain: f32,
    count_in: bool,
    cam: bool,
    /// 장치마다 잰 지연 보정 (표본)
    corr: HashMap<String, i64>,
}
impl Default for Cfg {
    fn default() -> Self {
        Cfg {
            host: String::new(),
            input: String::new(),
            output: String::new(),
            buffer: 128,
            in_mask: 1,
            out_pair: 0,
            monitor: 1,
            rv_kind: 2,
            rv_amt: 0.3,
            in_gain: 1.0,
            out_gain: 1.0,
            count_in: true,
            cam: false,
            corr: HashMap::new(),
        }
    }
}

fn cfg_path() -> Option<PathBuf> {
    Some(dirs::config_dir()?.join("AOJ Recorder").join("config.json"))
}
fn load_cfg() -> Cfg {
    cfg_path().and_then(|p| std::fs::read(p).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

#[derive(Serialize, Clone)]
struct DevInfo {
    name: String,
    ch: u16,
}
#[derive(Serialize, Clone)]
struct HostInfo {
    name: String,
    inputs: Vec<DevInfo>,
    outputs: Vec<DevInfo>,
}

struct Take {
    id: u64,
    a: f64,
    b: f64,
    punch: bool,
    t0: f64,
    sr: u32,
    audio: Vec<f32>,
    video: Option<(String, f64, Vec<u8>)>,
    wait_video: Option<Instant>,
    sent: bool,
}

enum Phase {
    Idle,
    Play,
    Rec { a: f64, b: Option<f64>, punch: bool },
    /// 끝난 뒤 늦게 들어오는 꼬리를 조금 더 받는 중
    Tail { until: Instant, a: f64, b: f64, punch: bool },
    Latency { until: Instant },
}

enum Running {
    None,
    Cpal(#[allow(dead_code)] cpal::Stream, #[allow(dead_code)] cpal::Stream),
    Fake(Arc<AtomicBool>),
}
impl Drop for Running {
    fn drop(&mut self) {
        if let Running::Fake(f) = self {
            f.store(false, Release);
        }
    }
}

struct Engine {
    hub: Arc<Hub>,
    core: Arc<rt::Core>,
    cfg: Cfg,
    hosts: Vec<HostInfo>,
    run: Running,
    rec: Option<HeapCons<f32>>,
    failed: Arc<AtomicBool>,
    err: String,
    sr: u32,
    in_ch: u16,
    out_ch: u16,
    buf: (u32, u32),
    phase: Phase,
    buffer: Vec<f32>,
    cursor: f64,
    title: String,
    takes: Vec<Take>,
    next_take: u64,
    cur_take: u64,
    fake: bool,
    gone_since: Option<Instant>,
}

pub fn run(hub: Arc<Hub>, rx: Receiver<Cmd>, fake: bool) {
    let mut e = Engine {
        hub,
        core: rt::Core::new(),
        cfg: load_cfg(),
        hosts: vec![],
        run: Running::None,
        rec: None,
        failed: Arc::new(AtomicBool::new(false)),
        err: String::new(),
        sr: 48000,
        in_ch: 0,
        out_ch: 0,
        buf: (0, 0),
        phase: Phase::Idle,
        buffer: vec![],
        cursor: 0.0,
        title: String::new(),
        takes: vec![],
        next_take: 1,
        cur_take: 0,
        fake,
        gone_since: None,
    };
    e.scan();
    e.open();
    e.state();
    let mut last_tick = Instant::now();
    loop {
        match rx.recv_timeout(Duration::from_millis(8)) {
            Ok(c) => e.cmd(c),
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
        e.poll();
        if last_tick.elapsed() > Duration::from_millis(33) {
            last_tick = Instant::now();
            e.tick();
        }
    }
}

fn secs(t: cpal::StreamInstant) -> f64 {
    t.as_nanos() as f64 / 1e9
}

impl Engine {
    fn scan(&mut self) {
        self.run = Running::None; // ASIO 는 한 번에 한 드라이버만 열 수 있음
        if self.fake {
            let d = || vec![DevInfo { name: "시험 장치".into(), ch: 2 }];
            self.hosts = vec![HostInfo { name: "시험".into(), inputs: d(), outputs: d() }];
            return;
        }
        self.hosts = cpal::available_hosts()
            .into_iter()
            .filter_map(|id| {
                let h = cpal::host_from_id(id).ok()?;
                let list = |input: bool| -> Vec<DevInfo> {
                    let Ok(ds) = h.devices() else { return vec![] };
                    ds.filter_map(|d| {
                        let c = if input { d.default_input_config() } else { d.default_output_config() }.ok()?;
                        Some(DevInfo { name: d.description().ok()?.name().to_string(), ch: c.channels() })
                    })
                    .collect()
                };
                let (inputs, outputs) = (list(true), list(false));
                (!inputs.is_empty() && !outputs.is_empty()).then(|| HostInfo { name: format!("{id:?}").to_uppercase(), inputs, outputs })
            })
            .collect();
    }

    /// 저장된 장치가 없거나 사라졌으면 쓸 수 있는 것으로 고름 (ASIO 가 있으면 먼저)
    fn pick(&mut self) -> bool {
        let find = |n: &str| self.hosts.iter().find(|h| h.name == n);
        let Some(h) = find(&self.cfg.host).or_else(|| find("ASIO")).or_else(|| self.hosts.first()) else {
            return false;
        };
        let name = |list: &[DevInfo], want: &str| -> String {
            list.iter().find(|d| d.name == want).or(list.first()).map(|d| d.name.clone()).unwrap_or_default()
        };
        self.cfg.input = name(&h.inputs, &self.cfg.input);
        self.cfg.output = if h.name == "ASIO" { self.cfg.input.clone() } else { name(&h.outputs, &self.cfg.output) };
        self.cfg.host = h.name.clone();
        true
    }

    fn corr_key(&self) -> String {
        format!("{}|{}|{}|{}|{}", self.cfg.host, self.cfg.input, self.cfg.output, self.sr, self.cfg.buffer)
    }

    fn apply(&mut self) {
        let c = &self.core;
        c.monitor.store(self.cfg.monitor, Relaxed);
        c.rv_kind.store(self.cfg.rv_kind, Relaxed);
        rt::set_f32(&c.rv_amt, self.cfg.rv_amt);
        rt::set_f32(&c.in_gain, self.cfg.in_gain);
        rt::set_f32(&c.out_gain, self.cfg.out_gain);
        c.in_mask.store(self.cfg.in_mask, Relaxed);
        c.out_pair.store(self.cfg.out_pair, Relaxed);
        c.corr.store(self.cfg.corr.get(&self.corr_key()).copied().unwrap_or(0), Relaxed);
    }

    fn save(&self) {
        if let Some(p) = cfg_path() {
            let _ = p.parent().map(std::fs::create_dir_all);
            let _ = std::fs::write(p, serde_json::to_vec_pretty(&self.cfg).unwrap_or_default());
        }
    }

    fn open(&mut self) {
        self.halt();
        self.run = Running::None;
        self.rec = None;
        self.err.clear();
        self.failed.store(false, Release);
        if !self.pick() {
            self.err = "쓸 수 있는 소리 장치가 없어요. 오디오 인터페이스를 연결하고 '장치 다시 찾기'를 눌러 주세요.".into();
            return;
        }
        let old_sr = self.sr;
        let r = if self.fake { self.open_fake() } else { self.open_cpal() };
        if let Err(e) = r {
            self.run = Running::None;
            self.err = format!("장치를 열 수 없어요. 다른 녹음 프로그램이 쓰고 있으면 끄고 다시 해 보세요. ({e})");
        }
        self.core.sr.store(self.sr, Release);
        if self.sr != old_sr {
            // 표본 속도가 바뀌면 가이드를 새로 받아야 함
            self.core.guide.store(Arc::new(Guide::empty()));
            self.title.clear();
        }
        self.apply();
    }

    fn states(&mut self, sr: u32) -> (InState, OutState) {
        let (mp, mc) = HeapRb::<f32>::new(sr as usize / 4).split();
        let (rp, rc) = HeapRb::<f32>::new(sr as usize * 10).split();
        self.rec = Some(rc);
        self.core.sr.store(sr, Release);
        self.core.out_ref.lock().valid = false;
        self.sr = sr;
        (InState { mon: mp, rec: rp, mono: Vec::with_capacity(8192) }, OutState { mon: mc, rv: Reverb::new(sr), mon_buf: Vec::with_capacity(8192) })
    }

    fn open_fake(&mut self) -> Result<(), String> {
        (self.in_ch, self.out_ch, self.buf) = (2, 2, (32, 2048));
        let (mut is, mut os) = self.states(48000);
        let core = self.core.clone();
        let on = Arc::new(AtomicBool::new(true));
        self.run = Running::Fake(on.clone());
        // 출력을 10ms 늦춰서 입력으로 되돌리는 가짜 장치. 드라이버는 지연 0이라고 말함
        std::thread::spawn(move || {
            let block = 480usize;
            let (start, mut n) = (Instant::now(), 0usize);
            let mut prev = vec![0.0f32; block * 2];
            while on.load(Acquire) {
                let t = n as f64 / 48000.0;
                let mut out = vec![0.0f32; block * 2];
                process_output(&core, &mut os, &mut out, 2, t);
                process_input(&core, &mut is, &prev, 2, t);
                prev = out;
                n += block;
                let due = Duration::from_secs_f64(n as f64 / 48000.0);
                if let Some(w) = due.checked_sub(start.elapsed()) {
                    std::thread::sleep(w);
                }
            }
        });
        Ok(())
    }

    fn open_cpal(&mut self) -> Result<(), String> {
        let s = |e: cpal::Error| e.to_string();
        let id = cpal::available_hosts()
            .into_iter()
            .find(|i| format!("{i:?}").to_uppercase() == self.cfg.host)
            .ok_or("장치 종류를 찾지 못했어요")?;
        let host = cpal::host_from_id(id).map_err(s)?;
        let find = |name: &str, input: bool| {
            host.devices().map_err(s)?.find(|d| {
                d.description().is_ok_and(|x| x.name() == name)
                    && if input { d.default_input_config().is_ok() } else { d.default_output_config().is_ok() }
            })
            .ok_or_else(|| format!("{name} 이(가) 없어요"))
        };
        let asio = self.cfg.host == "ASIO";
        let di = find(&self.cfg.input, true)?;
        let dout = if asio { di.clone() } else { find(&self.cfg.output, false)? };
        let (ic, oc) = (di.default_input_config().map_err(s)?, dout.default_output_config().map_err(s)?);
        // ASIO 는 48kHz 를 먼저, 윈도우 기본 장치는 출력 쪽 속도를 그대로 씀
        let sr = if asio && di.supported_output_configs().map_err(s)?.any(|c| c.min_sample_rate() <= 48000 && c.max_sample_rate() >= 48000) {
            48000
        } else {
            oc.sample_rate()
        };
        self.buf = match oc.buffer_size() {
            SupportedBufferSize::Range { min, max } => (*min, *max),
            _ => (0, 0),
        };
        let bs = if self.buf.1 > 0 { BufferSize::Fixed(self.cfg.buffer.clamp(self.buf.0.max(1), self.buf.1)) } else { BufferSize::Default };
        (self.in_ch, self.out_ch) = (ic.channels(), oc.channels());
        let (is, os) = self.states(sr);
        let icfg = StreamConfig { channels: ic.channels(), sample_rate: sr, buffer_size: bs };
        let ocfg = StreamConfig { channels: oc.channels(), sample_rate: sr, buffer_size: bs };
        let si = self.input(&di, icfg, ic.sample_format(), is)?;
        let so = self.output(&dout, ocfg, oc.sample_format(), os)?;
        so.play().map_err(s)?;
        si.play().map_err(s)?;
        self.run = Running::Cpal(si, so);
        Ok(())
    }

    fn input(&self, d: &cpal::Device, c: StreamConfig, f: SampleFormat, st: InState) -> Result<cpal::Stream, String> {
        match f {
            SampleFormat::F32 => self.input_t::<f32>(d, c, st),
            SampleFormat::F64 => self.input_t::<f64>(d, c, st),
            SampleFormat::I16 => self.input_t::<i16>(d, c, st),
            SampleFormat::I24 => self.input_t::<cpal::I24>(d, c, st),
            SampleFormat::I32 => self.input_t::<i32>(d, c, st),
            _ => Err(format!("지원하지 않는 입력 형식: {f}")),
        }
    }
    fn output(&self, d: &cpal::Device, c: StreamConfig, f: SampleFormat, st: OutState) -> Result<cpal::Stream, String> {
        match f {
            SampleFormat::F32 => self.output_t::<f32>(d, c, st),
            SampleFormat::F64 => self.output_t::<f64>(d, c, st),
            SampleFormat::I16 => self.output_t::<i16>(d, c, st),
            SampleFormat::I24 => self.output_t::<cpal::I24>(d, c, st),
            SampleFormat::I32 => self.output_t::<i32>(d, c, st),
            _ => Err(format!("지원하지 않는 출력 형식: {f}")),
        }
    }

    fn on_err(&self) -> impl FnMut(cpal::Error) + Send + 'static {
        let f = self.failed.clone();
        move |e: cpal::Error| {
            // 잠깐 끊긴 것(버퍼 비는 일)이나 우선순위 알림은 넘어가고, 진짜 멈춘 경우만 다시 엶
            use cpal::ErrorKind::*;
            if !matches!(e.kind(), Xrun | RealtimeDenied) {
                f.store(true, Release);
            }
        }
    }

    fn input_t<T>(&self, d: &cpal::Device, c: StreamConfig, mut st: InState) -> Result<cpal::Stream, String>
    where
        T: SizedSample + 'static,
        f32: FromSample<T>,
    {
        let core = self.core.clone();
        let ch = c.channels as usize;
        let mut tmp: Vec<f32> = Vec::with_capacity(8192 * ch);
        d.build_input_stream::<T, _, _>(
            c,
            move |x: &[T], info| {
                let t = info.timestamp();
                core.in_lat_us.store(t.callback.saturating_duration_since(t.capture).as_micros() as u32, Relaxed);
                tmp.clear();
                tmp.extend(x.iter().map(|v| f32::from_sample(*v)));
                process_input(&core, &mut st, &tmp, ch, secs(t.capture));
            },
            self.on_err(),
            None,
        )
        .map_err(|e| e.to_string())
    }

    fn output_t<T>(&self, d: &cpal::Device, c: StreamConfig, mut st: OutState) -> Result<cpal::Stream, String>
    where
        T: SizedSample + FromSample<f32> + 'static,
    {
        let core = self.core.clone();
        let ch = c.channels as usize;
        let mut tmp: Vec<f32> = Vec::with_capacity(8192 * ch);
        d.build_output_stream::<T, _, _>(
            c,
            move |x: &mut [T], info| {
                let t = info.timestamp();
                core.out_lat_us.store(t.playback.saturating_duration_since(t.callback).as_micros() as u32, Relaxed);
                tmp.clear();
                tmp.resize(x.len(), 0.0);
                process_output(&core, &mut st, &mut tmp, ch, secs(t.playback));
                for (o, v) in x.iter_mut().zip(&tmp) {
                    *o = T::from_sample(*v);
                }
            },
            self.on_err(),
            None,
        )
        .map_err(|e| e.to_string())
    }

    // ---------- 재생·녹음 ----------
    fn ready(&self) -> bool {
        !matches!(self.run, Running::None)
    }

    /// 재생을 멈추고 아무것도 안 하는 상태로
    fn halt(&mut self) {
        self.core.playing.store(false, Release);
        self.core.recording.store(false, Release);
        self.core.lt_start.store(-1, Release);
        self.core.stop_at.store(-1, Release);
        self.core.stop_req.store(false, Release);
        self.core.end_req.store(false, Release);
        self.phase = Phase::Idle;
        self.set_pos(self.cursor);
    }
    fn set_pos(&self, t: f64) {
        self.core.play_start_guide.store((t * self.sr as f64) as i64, Release);
    }

    fn roll(&mut self, from: f64, click_to: f64, stop_at: Option<f64>, rec: bool) {
        let sr = self.sr as f64;
        let k = |t: f64| (t * sr).round() as i64;
        self.halt();
        if let Some(r) = self.rec.as_mut() {
            r.clear();
        }
        self.buffer.clear();
        let c = &self.core;
        c.ci_from.store(k(from), Release);
        c.ci_to.store(k(click_to), Release);
        c.me_off_from.store(0, Release);
        c.me_off_to.store(0, Release);
        c.stop_at.store(stop_at.map_or(-1, k), Release);
        c.play_start_guide.store(k(from), Release);
        c.play_start_out.store(c.out_frames.load(Acquire) + (sr * 0.06) as u64, Release);
        c.playing.store(true, Release);
        if rec {
            c.rec_first.store(true, Release);
            c.recording.store(true, Release);
        }
    }

    fn record(&mut self, a: f64, b: Option<f64>, punch: bool) {
        if !self.ready() {
            return self.say("소리 장치가 열려 있지 않아요. AOJ Recorder에서 장치를 골라 주세요.");
        }
        let (bar, bpm) = {
            let g = self.core.guide.load();
            (60.0 / g.bpm * g.bpb as f64, g.bpm)
        };
        let a = a.max(0.0);
        let lead = punch || self.cfg.count_in;
        let from = if lead && bpm > 0.0 { a - bar } else { a };
        self.cursor = a;
        self.roll(from, if self.cfg.count_in { a } else { from }, b.map(|b| b + 0.25), true);
        // 시작까지 0.06초 여유가 있어서 첫 소리 전에 들어가요
        self.core.me_off_from.store((a * self.sr as f64).round() as i64, Release);
        self.core.me_off_to.store(b.map_or(i64::MAX, |b| (b * self.sr as f64).round() as i64), Release);
        self.cur_take = self.next_take;
        self.next_take += 1;
        self.phase = Phase::Rec { a, b, punch };
        self.hub.all(&json!({"t":"rec","take":self.cur_take,"a":a,"b":b,"punch":punch,"from":from}));
        self.state();
    }

    fn stop(&mut self) {
        match self.phase {
            Phase::Rec { a, b, punch } => {
                let end = b.unwrap_or_else(|| self.core.pos_secs());
                self.phase = Phase::Tail { until: Instant::now() + Duration::from_millis(250), a, b: end, punch };
            }
            Phase::Play => {
                self.cursor = self.core.pos_secs().max(0.0);
                self.halt();
                self.state();
            }
            Phase::Latency { .. } => {
                self.halt();
                self.state();
            }
            _ => {}
        }
    }

    fn finish(&mut self, a: f64, b: f64, punch: bool) {
        let sr = self.sr as f64;
        let id = self.cur_take;
        let t0 = (self.core.rec_t0.load(Acquire) - self.core.corr.load(Acquire)) as f64 / sr;
        let audio = std::mem::take(&mut self.buffer);
        self.halt();
        let b = if punch { b } else { b.min(t0 + audio.len() as f64 / sr) };
        if audio.is_empty() || b - a < 0.2 {
            self.hub.all(&json!({"t":"rec_cancel","take":id}));
            self.say(if audio.is_empty() { "들어온 소리가 없어요. 입력 장치를 확인해 주세요." } else { "녹음이 너무 짧아요." });
            return self.state();
        }
        self.takes.push(Take { id, a, b, punch, t0, sr: self.sr, audio, video: None, wait_video: self.cfg.cam.then(Instant::now), sent: false });
        self.hub.all(&json!({"t":"rec_end","take":id}));
        self.state();
        self.send_takes();
    }

    /// 아직 못 보낸 녹음을 스튜디오로. 영상을 기다리는 것은 조금 뒤에
    fn send_takes(&mut self) {
        if !self.hub.has_studio() {
            return;
        }
        let hub = self.hub.clone();
        for t in self.takes.iter_mut().filter(|t| !t.sent) {
            if t.wait_video.is_some_and(|w| w.elapsed() < Duration::from_secs(30)) {
                continue;
            }
            t.sent = true;
            let v = t.video.as_ref();
            hub.to_studio(Out::Text(
                json!({"t":"take","id":t.id,"a":t.a,"b":t.b,"punch":t.punch,"t0":t.t0,"sr":t.sr,"frames":t.audio.len(),
                    "video": v.map(|v| json!({"mime":v.0,"vt0":v.1,"size":v.2.len()}))})
                .to_string(),
            ));
            for c in t.audio.chunks(1 << 18) {
                let mut m = vec![TAG_AUDIO, 0, 0, 0];
                m.extend(c.iter().flat_map(|x| x.to_le_bytes()));
                hub.to_studio(Out::Bin(m));
            }
            if let Some(v) = v {
                for c in v.2.chunks(1 << 20) {
                    let mut m = vec![TAG_VIDEO, 0, 0, 0];
                    m.extend_from_slice(c);
                    hub.to_studio(Out::Bin(m));
                }
            }
            hub.to_studio(Out::Text(json!({"t":"take_end","id":t.id}).to_string()));
        }
    }

    fn poll(&mut self) {
        // 녹음 소리 모으기
        if let Some(r) = self.rec.as_mut() {
            if self.core.recording.load(Acquire) {
                self.buffer.extend(r.pop_iter());
            }
        }
        if self.failed.swap(false, AcqRel) {
            if let Phase::Rec { a, b, punch } = self.phase {
                let end = b.unwrap_or_else(|| self.core.pos_secs());
                self.finish(a, end, punch); // 장치가 끊겨도 그때까지 녹음한 것은 살림
            }
            self.open();
            if self.err.is_empty() {
                self.say("소리 장치 설정이 바뀌어서 다시 열었어요.");
            }
            self.state();
        }
        let now = Instant::now();
        match self.phase {
            Phase::Rec { .. } if self.core.stop_req.swap(false, AcqRel) => self.stop(),
            Phase::Play if self.core.end_req.swap(false, AcqRel) => {
                self.cursor = 0.0;
                self.halt();
                self.state();
            }
            Phase::Tail { until, a, b, punch } if now >= until => self.finish(a, b, punch),
            Phase::Latency { until } if now >= until => self.latency_done(),
            _ => {}
        }
        if self.takes.iter().any(|t| !t.sent) {
            self.send_takes();
        }
        // 스튜디오 창이 닫힌 채 잠깐 지나면 재생을 멈춤 (새로고침은 괜찮게)
        if self.gone_since.is_some_and(|g| g.elapsed() > Duration::from_secs(4)) {
            self.gone_since = None;
            if matches!(self.phase, Phase::Play) {
                self.stop();
            }
        }
    }

    fn latency_test(&mut self) {
        if !self.ready() {
            return self.say("소리 장치를 먼저 골라 주세요.");
        }
        let c = self.core.clone();
        let from = c.out_frames.load(Acquire) as i64 + (self.sr as f64 * 0.5) as i64;
        self.halt();
        if let Some(r) = self.rec.as_mut() {
            r.clear();
        }
        self.buffer.clear();
        c.lt_start.store(from, Release);
        c.rec_first.store(true, Release);
        c.recording.store(true, Release);
        self.phase = Phase::Latency { until: Instant::now() + Duration::from_secs_f64(0.5 + rt::LT_STEP * rt::LT_N as f64 + 0.6) };
        self.state();
    }

    fn latency_done(&mut self) {
        let (out0, lt) = (self.core.rec_out0.load(Acquire), self.core.lt_start.load(Acquire));
        let r = analyze_latency(&self.buffer, out0, lt, self.sr as f64);
        self.buffer.clear();
        self.halt();
        match r {
            Ok(v) => {
                let k = self.corr_key();
                self.cfg.corr.insert(k, v);
                self.apply();
                self.save();
                self.say("지연을 재서 녹음 위치에 맞췄어요.");
            }
            Err(m) => self.say(m),
        }
        self.state();
    }

    // ---------- 명령 ----------
    fn cmd(&mut self, c: Cmd) {
        match c {
            Cmd::Json(v) => self.json(&v),
            Cmd::Guide(g, title) => {
                if !matches!(self.phase, Phase::Idle) {
                    self.halt();
                }
                self.core.guide.store(Arc::new(g));
                self.title = title;
                self.state();
            }
            Cmd::Video { take, mime, vt0, data } => {
                if let Some(t) = self.takes.iter_mut().find(|t| t.id == take && !t.sent) {
                    t.wait_video = None;
                    if !data.is_empty() {
                        t.video = Some((mime, vt0, data));
                    }
                }
                self.send_takes();
            }
            Cmd::StudioHello => {
                self.gone_since = None;
                // 못 받았다고 볼 수 있는 것(받았다는 답이 없던 것)을 다시 보냄
                self.takes.iter_mut().for_each(|t| t.sent = false);
                self.state();
                self.send_takes();
            }
            Cmd::StudioGone => {
                self.gone_since = Some(Instant::now());
                self.state();
            }
        }
    }

    fn json(&mut self, v: &Value) {
        let busy = matches!(self.phase, Phase::Rec { .. } | Phase::Tail { .. } | Phase::Latency { .. });
        let num = |k: &str| v[k].as_f64().filter(|x| x.is_finite());
        match v["t"].as_str().unwrap_or("") {
            "state" => self.state(),
            "take_ok" => self.takes.retain(|t| Some(t.id) != v["id"].as_u64()),
            "stop" => self.stop(),
            _ if busy => {}
            "play" => {
                if !self.ready() {
                    return self.say("소리 장치가 열려 있지 않아요.");
                }
                let from = num("from").unwrap_or(self.cursor).max(0.0);
                self.cursor = from;
                self.roll(from, from, None, false);
                self.phase = Phase::Play;
                self.state();
            }
            "seek" => {
                let to = num("to").unwrap_or(0.0).max(0.0);
                self.cursor = to;
                if matches!(self.phase, Phase::Play) {
                    // 재생 중이면 그 자리에서 이어서 재생
                    self.roll(to, to, None, false);
                    self.phase = Phase::Play;
                } else {
                    self.halt();
                }
                self.state();
            }
            "record" => {
                let a = num("a").unwrap_or(self.cursor);
                self.record(a, num("b").filter(|b| *b > a), v["punch"] == true)
            }
            "latency" => self.latency_test(),
            "scan" => {
                self.halt();
                self.scan();
                self.open();
                self.state();
            }
            "set" => {
                let old = (self.cfg.host.clone(), self.cfg.input.clone(), self.cfg.output.clone(), self.cfg.buffer);
                let mut m = serde_json::to_value(&self.cfg).unwrap_or(json!({}));
                if let (Some(m), Some(s)) = (m.as_object_mut(), v["cfg"].as_object()) {
                    for (k, x) in s.iter().filter(|(k, _)| *k != "corr") {
                        if m.contains_key(k) {
                            m.insert(k.clone(), x.clone());
                        }
                    }
                }
                if let Ok(mut c) = serde_json::from_value::<Cfg>(m) {
                    c.monitor = c.monitor.min(2);
                    c.rv_kind = c.rv_kind.min(4);
                    c.rv_amt = c.rv_amt.clamp(0.0, 1.0);
                    c.in_gain = c.in_gain.clamp(0.0, 4.0);
                    c.out_gain = c.out_gain.clamp(0.0, 1.0);
                    c.buffer = c.buffer.clamp(16, 8192);
                    if c.in_mask == 0 {
                        c.in_mask = 1;
                    }
                    self.cfg = c;
                    if old != (self.cfg.host.clone(), self.cfg.input.clone(), self.cfg.output.clone(), self.cfg.buffer) {
                        self.open();
                    } else {
                        self.apply();
                    }
                    self.save();
                }
                self.state();
            }
            _ => {}
        }
    }

    // ---------- 소식 ----------
    fn say(&self, m: &str) {
        self.hub.all(&json!({"t":"toast","msg":m}));
    }
    fn phase_name(&self) -> &'static str {
        match self.phase {
            Phase::Idle => "idle",
            Phase::Play => "play",
            Phase::Rec { .. } => "rec",
            Phase::Tail { .. } => "tail",
            Phase::Latency { .. } => "latency",
        }
    }
    fn state(&self) {
        let g = self.core.guide.load();
        let mut cfg = serde_json::to_value(&self.cfg).unwrap_or(json!({}));
        cfg.as_object_mut().map(|m| m.remove("corr"));
        self.hub.all(&json!({
            "t":"state","ver":env!("CARGO_PKG_VERSION"),"sr":self.sr,"ready":self.ready(),"err":self.err,"cfg":cfg,"hosts":self.hosts,
            "in_ch":self.in_ch,"out_ch":self.out_ch,"buf_min":self.buf.0,"buf_max":self.buf.1,
            "corr":self.cfg.corr.get(&self.corr_key()).map(|c| *c as f64 / self.sr as f64 * 1000.0),
            "guide":{"title":self.title,"dur":g.frames as f64 / self.sr as f64,"bpm":g.bpm,"bpb":g.bpb,"first":g.first},
            "phase":self.phase_name(),"cursor":self.cursor,"studio":self.hub.has_studio(),"unsent":self.takes.len()
        }));
    }
    fn tick(&self) {
        let c = &self.core;
        let lv = f32::from_bits(c.level.swap(0, Relaxed));
        self.hub.all(&json!({
            "t":"tick","pos":c.pos_secs() - if self.core.playing.load(Acquire) { c.out_lat_us.load(Relaxed) as f64 / 1e6 } else { 0.0 },
            "phase":self.phase_name(),"lv":lv,"in_ms":c.in_lat_us.load(Relaxed) as f64 / 1000.0,"out_ms":c.out_lat_us.load(Relaxed) as f64 / 1000.0
        }));
    }
}
