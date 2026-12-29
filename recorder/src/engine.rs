//! 장치를 열고, 가이드 재생·녹음·지연 측정을 이끄는 쓰레드.
use crate::hub::{Cmd, Hub, Out};
use crate::fx::FxSet;
use crate::rt::STEMS;
use crate::rt::{self, analyze_latency, process_input, process_output, Guide, InState, OutState};
use crate::room::{mix_gain, Room, Track, MAX_CH};
use crate::server::{TAG_AIR, TAG_FILE, TAG_VIDEO};
use crate::synth::Ev;
use crate::tone;
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{BufferSize, FromSample, Sample, SampleFormat, SizedSample, StreamConfig, SupportedBufferSize};
use crossbeam_channel::{Receiver, RecvTimeoutError};
use parking_lot::Mutex;
use ringbuf::traits::{Consumer, Producer, Split};
use ringbuf::{HeapCons, HeapProd, HeapRb};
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
    /// 미디 건반 이름 (비어 있으면 첫 번째)
    midi: String,
    /// 건반 소리: 0 피아노, 1 오르간, 2 패드, 3 스트링
    tone: u8,
    /// 말하기용 입력 번호 (255 = 없음)
    talk_in: u8,
    talk_gain: f32,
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
            midi: String::new(),
            tone: 0,
            talk_in: 255,
            talk_gain: 1.0,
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
    /// 컴퓨터의 기본 입력·출력 장치 이름 (처음 켰을 때 고름)
    #[serde(skip)]
    def: (String, String),
}

struct Take {
    id: u64,
    a: f64,
    b: f64,
    punch: bool,
    t0: f64,
    sr: u32,
    /// 트랙마다의 소리
    audio: Arc<Vec<Vec<f32>>>,
    /// 따로 녹음한 입력 번호들 (0부터). 비어 있으면 고른 입력 하나
    chs: Vec<u8>,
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

/// 미디 건반에서 온 것을 소리 내는 쪽과 녹음하는 쪽에 나눠 줌
#[derive(Default)]
struct MidiIn {
    out: Option<HeapProd<[u8; 3]>>,
    rec: Vec<Ev>,
    count: u32,
}

struct Engine {
    hub: Arc<Hub>,
    midi: Arc<Mutex<MidiIn>>,
    midi_conn: Option<midir::MidiInputConnection<()>>,
    midi_names: Vec<String>,
    room: Option<Room>,
    air: Option<HeapCons<f32>>,
    talk: Option<HeapProd<f32>>,
    exported: Vec<PathBuf>,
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
    /// 스튜디오가 따로 녹음해 달라고 한 입력 번호들 (0부터)
    inputs: Vec<u8>,
    /// 녹음하는 중인 입력마다의 소리
    multi: Vec<Vec<f32>>,
    /// 저절로 다시 연 때 (계속 되풀이하지 않게)
    reopened: Vec<Instant>,
    /// 맥에서 마이크 사용이 꺼져 있음
    mic_off: bool,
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
        midi: Arc::default(),
        midi_conn: None,
        midi_names: vec![],
        room: None,
        air: None,
        talk: None,
        exported: vec![],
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
        inputs: vec![],
        multi: vec![],
        reopened: vec![],
        mic_off: false,
        cursor: 0.0,
        title: String::new(),
        takes: vec![],
        next_take: 1,
        cur_take: 0,
        fake,
        gone_since: None,
    };
    e.scan();
    e.scan_midi();
    #[cfg(target_os = "macos")]
    if !fake && crate::mac::mic() == crate::mac::Mic::Ask {
        e.err = "마이크 사용을 묻는 창이 뜨면 허용을 눌러 주세요. 오디오 인터페이스로 녹음하려면 꼭 필요해요.".into();
        e.state();
        crate::mac::ask_mic();
    }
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

/// 장치의 채널 수. 맥의 기본 설정은 첫 묶음의 채널만 세는 장치가 있어서, 모든 묶음을 더한 값을 씀
fn channels(d: &cpal::Device, input: bool, def: u16) -> u16 {
    if !cfg!(target_os = "macos") {
        return def;
    }
    let max = if input { d.supported_input_configs().ok().and_then(|c| c.map(|c| c.channels()).max()) } else { d.supported_output_configs().ok().and_then(|c| c.map(|c| c.channels()).max()) };
    max.unwrap_or(0).max(def)
}

fn secs(t: cpal::StreamInstant) -> f64 {
    t.as_nanos() as f64 / 1e9
}

impl Engine {
    fn scan(&mut self) {
        self.run = Running::None; // ASIO 는 한 번에 한 드라이버만 열 수 있음
        if self.fake {
            let d = |ch| vec![DevInfo { name: "시험 장치".into(), ch }];
            self.hosts = vec![HostInfo { name: "시험".into(), inputs: d(12), outputs: d(2), def: Default::default() }];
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
                        Some(DevInfo { name: d.description().ok()?.name().to_string(), ch: channels(&d, input, c.channels()) })
                    })
                    .collect()
                };
                let (inputs, outputs) = (list(true), list(false));
                (!inputs.is_empty() && !outputs.is_empty()).then(|| {
                    let name = format!("{id:?}").to_uppercase();
                    let n = |d: Option<cpal::Device>| d.and_then(|d| Some(d.description().ok()?.name().to_string())).unwrap_or_default();
                    // ASIO 는 장치를 살펴보는 것만으로도 드라이버가 열려서 묻지 않음
                    let def = if name == "ASIO" { Default::default() } else { (n(h.default_input_device()), n(h.default_output_device())) };
                    HostInfo { name, inputs, outputs, def }
                })
            })
            .collect();
    }

    /// 저장된 장치가 없거나 사라졌으면 쓸 수 있는 것으로 고름 (ASIO 가 있으면 먼저)
    fn pick(&mut self) -> bool {
        let find = |n: &str| self.hosts.iter().find(|h| h.name == n);
        let Some(h) = find(&self.cfg.host).or_else(|| find("ASIO")).or_else(|| self.hosts.first()) else {
            return false;
        };
        let name = |list: &[DevInfo], want: &str, def: &str| -> String {
            list.iter().find(|d| d.name == want).or_else(|| list.iter().find(|d| d.name == def)).or(list.first()).map(|d| d.name.clone()).unwrap_or_default()
        };
        self.cfg.input = name(&h.inputs, &self.cfg.input, &h.def.0);
        self.cfg.output = if h.name == "ASIO" { self.cfg.input.clone() } else { name(&h.outputs, &self.cfg.output, &h.def.1) };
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
        c.in_mask.store(self.hear_mask(), Relaxed);
        c.out_pair.store(self.cfg.out_pair, Relaxed);
        rt::set_f32(&c.talk_gain, self.cfg.talk_gain);
        c.tone.store(self.cfg.tone, Relaxed);
        c.talk_in.store(self.cfg.talk_in, Relaxed);
        if self.room.is_some() && c.syn_on.load(Relaxed) {
            tone::load(self.cfg.tone);
        }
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
        #[cfg(target_os = "macos")]
        {
            self.mic_off = !self.fake && crate::mac::mic() == crate::mac::Mic::Off;
            if self.mic_off {
                self.err = "맥이 AOJ Recorder의 마이크 사용을 막고 있어요. 시스템 설정의 개인정보 보호 및 보안, 마이크에서 AOJ Recorder를 켠 다음 프로그램을 다시 열어 주세요.".into();
                self.caps();
                return;
            }
        }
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
        self.caps();
        self.apply();
    }

    fn states(&mut self, sr: u32) -> (InState, OutState) {
        let (mp, mc) = HeapRb::<f32>::new(sr as usize / 4).split();
        let n = self.room.as_ref().map_or(1, |r| r.channels());
        // 스튜디오에서 입력 여러 개를 따로 녹음할 때도 넉넉하게
        let multi = if self.room.is_none() { self.in_ch.min(MAX_CH as u16) as usize } else { 0 };
        let (rp, rc) = HeapRb::<f32>::new((sr as usize * 6 * n).max(sr as usize * 3 * multi)).split();
        self.rec = Some(rc);
        let (ap, ac) = HeapRb::<f32>::new(sr as usize).split();
        let (tp, tc) = HeapRb::<f32>::new(sr as usize).split();
        let (kp, kc) = HeapRb::<[u8; 3]>::new(512).split();
        (self.air, self.talk) = (Some(ac), Some(tp));
        self.midi.lock().out = Some(kp);
        self.core.clk.store(f64::MAX.to_bits(), Release);
        self.core.sr.store(sr, Release);
        self.core.out_ref.lock().valid = false;
        self.sr = sr;
        (
            InState::new(sr, mp, rp, ap),
            OutState::new(sr, mc, tc, kc),
        )
    }

    fn open_fake(&mut self) -> Result<(), String> {
        (self.in_ch, self.out_ch, self.buf) = (12, 2, (32, 2048));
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
                // 되돌아온 왼쪽 소리를 채널마다 조금씩 작게 (채널이 섞이지 않는지 보려고)
                let inp: Vec<f32> = prev.chunks(2).flat_map(|f| (0..12).map(|c| f[0] * (1.0 - c as f32 * 0.05))).collect();
                process_input(&core, &mut is, &inp, 12, t);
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
        (self.in_ch, self.out_ch) = (channels(&di, true, ic.channels()), channels(&dout, false, oc.channels()));
        let (is, os) = self.states(sr);
        // 윈도우 기본 소리는 버퍼가 커도 녹음이 늦어지지 않고, 작으면 컴퓨터가 바쁠 때 소리가 빠짐
        let ibs = if self.cfg.host == "WASAPI" { BufferSize::Fixed(sr / 10) } else { bs };
        let icfg = StreamConfig { channels: self.in_ch, sample_rate: sr, buffer_size: ibs };
        let ocfg = StreamConfig { channels: self.out_ch, sample_rate: sr, buffer_size: bs };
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
        self.multi = vec![vec![]; if self.room.is_none() { self.inputs.len() } else { 0 }];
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
        let (bar, bpm, first) = {
            let g = self.core.guide.load();
            (60.0 / g.bpm * g.bpb as f64, g.bpm, g.first)
        };
        let a = a.max(0.0);
        let lead = punch || self.cfg.count_in;
        let (from, to) = if lead && bpm > 0.0 { lead_in(a, first, bar) } else { (a, a) };
        self.cursor = a;
        self.roll(from, if self.cfg.count_in { to } else { from }, b.map(|b| b + 0.25), true);
        // 시작까지 0.06초 여유가 있어서 첫 소리 전에 들어가요
        self.core.me_off_from.store((a * self.sr as f64).round() as i64, Release);
        self.core.me_off_to.store(b.map_or(i64::MAX, |b| (b * self.sr as f64).round() as i64), Release);
        if let Some(r) = self.room.as_mut() {
            self.midi.lock().rec.clear();
            match r.begin(self.sr) {
                Ok(id) => self.cur_take = id,
                Err(e) => {
                    self.halt();
                    self.say(&format!("녹음 파일을 만들 수 없어요. 디스크 공간과 폴더를 확인해 주세요. ({e})"));
                    return self.state();
                }
            }
        } else {
            self.cur_take = self.next_take;
            self.next_take += 1;
        }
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
                self.caps();
                self.state();
            }
            _ => {}
        }
    }

    fn finish(&mut self, a: f64, b: f64, punch: bool) {
        if self.room.is_some() {
            return self.finish_room(a, b, punch);
        }
        let sr = self.sr as f64;
        let id = self.cur_take;
        let t0 = (self.core.rec_t0.load(Acquire) - self.core.corr.load(Acquire)) as f64 / sr;
        let one = std::mem::take(&mut self.buffer);
        let multi = std::mem::take(&mut self.multi);
        let (audio, chs) = if self.inputs.is_empty() { (vec![one], vec![]) } else { (multi, self.inputs.clone()) };
        let len = audio.first().map_or(0, |x| x.len());
        self.halt();
        let b = if punch { b } else { b.min(t0 + len as f64 / sr) };
        if len == 0 || b - a < 0.2 {
            self.hub.all(&json!({"t":"rec_cancel","take":id}));
            self.say(if len == 0 { "들어온 소리가 없어요. 입력 장치를 확인해 주세요." } else { "녹음이 너무 짧아요." });
            return self.state();
        }
        self.takes.push(Take { id, a, b, punch, t0, sr: self.sr, audio: Arc::new(audio), chs, video: None, wait_video: self.cfg.cam.then(Instant::now), sent: false });
        self.hub.all(&json!({"t":"rec_end","take":id}));
        self.state();
        self.send_takes();
    }

    // ---------- 레코딩 룸 ----------
    /// 따로 녹음할 입력과 섞을 자리를 콜백에 알림
    fn caps(&self) {
        let c = &self.core;
        c.in_mask.store(self.hear_mask(), Relaxed);
        let Some(r) = &self.room else {
            for (k, ch) in self.inputs.iter().enumerate() {
                c.cap[k].store(*ch, Relaxed);
                c.cap_pan[k].store(0, Relaxed);
            }
            c.n_cap.store(self.inputs.len() as u32, Release);
            c.syn_on.store(false, Release);
            c.fx.store(Arc::default()); // 트랙 이펙트는 레코딩 룸에서만
            return c.air_on.store(false, Release);
        };
        let mut k = 0;
        for t in &r.tracks {
            for (i, ch) in t.ch.iter().enumerate() {
                c.cap[k].store(*ch, Relaxed);
                c.cap_pan[k].store(if t.ch.len() == 2 { i as u8 + 1 } else { 0 }, Relaxed);
                k += 1;
            }
        }
        if k == 0 {
            c.cap[0].store(255, Relaxed); // 미디만 녹음: 조용한 한 칸
            k = 1;
        }
        rt::set_f32(&c.air_gain, mix_gain(r.tracks.iter().filter(|t| !t.ch.is_empty()).count()));
        // 마이크 트랙과 같이 쓰는 방에서는 건반 소리가 마이크로 들어갈 수 있어서, 녹음해 둔 건반이 있을 때만 켬
        let keys = (r.tracks.iter().any(|t| t.midi) && r.tracks.iter().all(|t| t.ch.is_empty())) || r.takes.iter().any(|t| !t.midi_name.is_empty());
        if keys {
            tone::load(self.cfg.tone);
        }
        c.syn_on.store(keys, Release);
        c.n_cap.store(k as u32, Release);
    }

    /// 내 소리 듣기에 쓸 입력: 스튜디오가 고른 입력이 있으면 그 입력들
    fn hear_mask(&self) -> u64 {
        if self.room.is_some() || self.inputs.is_empty() {
            return self.cfg.in_mask;
        }
        self.inputs.iter().fold(0, |m, c| m | 1 << c)
    }
    /// 스튜디오에서 따로 녹음할 입력들
    fn set_inputs(&mut self, l: Vec<u8>) {
        self.inputs = l;
        if self.room.is_none() {
            self.caps();
        }
    }

    fn open_room(&mut self, title: &str, tracks: Vec<Track>) {
        let base = dirs::document_dir().or_else(dirs::home_dir).unwrap_or_else(std::env::temp_dir).join("AOJ Recorder");
        let used: usize = tracks.iter().map(|t| t.ch.len()).sum();
        if tracks.is_empty() || used > MAX_CH || tracks.iter().any(|t| t.ch.len() > 2 || (t.ch.is_empty() && !t.midi)) {
            return self.say("트랙 설정이 맞지 않아요. 입력 세팅을 다시 해 주세요.");
        }
        let n = self.room.as_ref().map(|r| r.channels());
        let r = match Room::open(&base, title, tracks) {
            Ok(r) => r,
            Err(e) => return self.say(&format!("녹음 폴더를 만들 수 없어요. ({e})")),
        };
        let again = n != Some(r.channels()) || !self.ready();
        self.room = Some(r);
        if again {
            self.open(); // 채널 수가 바뀌면 녹음 그릇 크기도 바뀜
        } else {
            self.halt();
            self.caps();
        }
        self.open_midi();
        self.remix();
        self.room_state();
        self.state();
    }
    fn close_room(&mut self) {
        if self.room.take().is_some() {
            self.halt();
            self.midi_conn = None;
            self.open();
            self.state();
        }
    }
    fn room_state(&self) {
        if let Some(r) = &self.room {
            self.hub.all(&json!({"t":"room","title":r.title,"dir":r.dir.to_string_lossy(),"tracks":r.tracks,"peak":crate::room::PEAK_SEC,
                "takes":r.takes.iter().map(|t| json!({"id":t.id,"a":t.a,"b":t.b,"t0":t.t0,"on":t.on,"punch":t.punch,"names":t.names,"midi":t.midi_name,"sr":t.sr,"peaks":t.peaks})).collect::<Vec<_>>()}));
        }
    }
    /// 켜 둔 테이크를 섞어 재생에 얹음
    fn remix(&self) {
        let Some(r) = &self.room else { return };
        let me = r.comp_mix(self.sr);
        let g = self.core.guide.load();
        // 가이드가 없거나 짧아도 녹음한 데까지는 들려야 함
        let sr = self.sr as f64;
        let midi: Vec<(i64, [u8; 3])> = r.comp_midi().into_iter().map(|(t, m)| ((t * sr).round() as i64, m)).collect();
        let frames = g.frames.max((me.len() / 2) as u64).max(midi.last().map_or(0, |e| e.0.max(0) as u64 + self.sr as u64));
        self.core.guide.store(Arc::new(Guide { data: g.data.clone(), stems: g.stems.clone(), me: Arc::new(me), me_ch: 2, midi: Arc::new(midi), frames, bpm: g.bpm, first: g.first, bpb: g.bpb }));
    }
    fn finish_room(&mut self, a: f64, b: f64, punch: bool) {
        self.drain();
        let t0 = (self.core.rec_t0.load(Acquire) - self.core.corr.load(Acquire)) as f64 / self.sr as f64;
        let none = self.core.rec_first.load(Acquire);
        self.halt();
        let ev = std::mem::take(&mut self.midi.lock().rec);
        let (id, sr) = (self.cur_take, self.sr);
        let Some(r) = self.room.as_mut() else { return };
        let res = if none {
            r.cancel();
            Ok(None)
        } else {
            r.end(a, b, punch, t0, sr, ev)
        };
        match res {
            Ok(Some(_)) => {
                self.hub.all(&json!({"t":"rec_end","take":id}));
                self.remix();
                self.room_state();
            }
            Ok(None) => {
                self.hub.all(&json!({"t":"rec_cancel","take":id}));
                self.say(if none { "들어온 소리가 없어요. 입력 장치를 확인해 주세요." } else { "녹음이 너무 짧아요." });
            }
            Err(e) => self.say(&format!("녹음 파일을 저장하지 못했어요. 디스크 공간을 확인해 주세요. ({e})")),
        }
        self.state();
    }
    /// 녹음 그릇에 쌓인 것을 옮김
    fn drain(&mut self) {
        let Some(c) = self.rec.as_mut() else { return };
        self.buffer.extend(c.pop_iter());
        // 지연 재기는 늘 고른 입력 하나로 함
        if matches!(self.phase, Phase::Latency { .. }) || (self.room.is_none() && self.multi.is_empty()) {
            return;
        }
        if self.room.is_none() {
            let n = self.multi.len();
            let k = self.buffer.len() / n * n;
            for (i, m) in self.multi.iter_mut().enumerate() {
                m.extend(self.buffer[..k].iter().skip(i).step_by(n));
            }
            self.buffer.drain(..k);
            return;
        }
        let n = self.core.n_cap.load(Relaxed).max(1) as usize;
        let k = self.buffer.len() / n * n;
        if let (Some(r), true) = (self.room.as_mut(), k > 0) {
            let e = r.write(&self.buffer[..k], self.sr);
            self.buffer.drain(..k);
            if let Err(e) = e {
                self.say(&format!("녹음을 디스크에 적지 못하고 있어요. 공간을 확인해 주세요. ({e})"));
                self.stop();
            }
        }
    }
    fn scan_midi(&mut self) {
        self.midi_names = match midir::MidiInput::new("AOJ Recorder") {
            Ok(m) => m.ports().iter().filter_map(|p| m.port_name(p).ok()).collect(),
            Err(_) => vec![],
        };
        if self.fake {
            self.midi_names.insert(0, "시험 건반".into());
        }
    }
    fn open_midi(&mut self) {
        self.midi_conn = None;
        self.scan_midi();
        if self.room.as_ref().is_none_or(|r| r.midi_name().is_none()) {
            return;
        }
        if !self.midi_names.contains(&self.cfg.midi) {
            self.cfg.midi = self.midi_names.first().cloned().unwrap_or_default();
        }
        let Ok(m) = midir::MidiInput::new("AOJ Recorder") else { return };
        let Some(p) = m.ports().into_iter().find(|p| m.port_name(p).is_ok_and(|n| n == self.cfg.midi)) else { return };
        let (core, to) = (self.core.clone(), self.midi.clone());
        self.midi_conn = m.connect(&p, "aoj", move |_, b, _| midi_in(&core, &to, b), ()).ok();
        if self.midi_conn.is_none() {
            self.say("미디 건반을 열 수 없어요. 다른 음악 프로그램이 쓰고 있으면 꺼 주세요.");
        }
    }
    fn export(&mut self) {
        let Some(r) = &self.room else { return };
        let g = self.core.guide.load();
        match r.export(self.sr, g.bpm, g.bpb) {
            Ok(f) if !f.is_empty() => {
                let list: Vec<Value> = f.iter().map(|p| json!({"name":p.file_name().unwrap_or_default().to_string_lossy(),"size":p.metadata().map_or(0, |m| m.len())})).collect();
                self.exported = f;
                self.hub.all(&json!({"t":"exported","files":list}));
            }
            Ok(_) => self.say("내보낼 녹음이 없어요. 먼저 녹음하거나 테이크를 켜 주세요."),
            Err(e) => self.say(&format!("파일을 만들지 못했어요. ({e})")),
        }
    }
    /// 내보낸 파일의 한 조각 (달라고 할 때마다 하나씩)
    fn file_part(&self, i: usize, off: u64) {
        use std::io::{Read, Seek, SeekFrom};
        let mut m = vec![TAG_FILE, i as u8, 0, 0];
        let ok = self.exported.get(i).is_some_and(|p| {
            std::fs::File::open(p).and_then(|mut f| f.seek(SeekFrom::Start(off)).and_then(|_| f.take(1 << 21).read_to_end(&mut m))).is_ok()
        });
        if ok {
            self.hub.to_studio(Out::Bin(m));
        } else {
            self.hub.all(&json!({"t":"file_err","i":i}));
        }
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
            let mut head = json!({"t":"take","id":t.id,"a":t.a,"b":t.b,"punch":t.punch,"t0":t.t0,"sr":t.sr,"frames":t.audio[0].len(),
                "video": v.map(|v| json!({"mime":v.0,"vt0":v.1,"size":v.2.len()}))});
            if !t.chs.is_empty() {
                head["chs"] = json!(t.chs);
            }
            hub.to_studio(Out::Text(head.to_string()));
            for (ch, x) in t.audio.iter().enumerate() {
                for from in (0..x.len()).step_by(1 << 18) {
                    hub.to_studio(Out::Pcm { d: t.audio.clone(), ch, from, to: (from + (1 << 18)).min(x.len()) });
                }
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
        if self.core.recording.load(Acquire) {
            self.drain();
        }
        if let (true, Some(a)) = (self.core.air_on.load(Relaxed), self.air.as_mut()) {
            let mut m = vec![TAG_AIR, 0, 0, 0];
            m.extend(a.pop_iter().flat_map(|x| x.to_le_bytes()));
            if m.len() > 4 {
                self.hub.to_studio(Out::Bin(m));
            }
        }
        if self.failed.swap(false, AcqRel) {
            if let Phase::Rec { a, b, punch } = self.phase {
                let end = b.unwrap_or_else(|| self.core.pos_secs());
                self.finish(a, end, punch); // 장치가 끊겨도 그때까지 녹음한 것은 살림
            }
            // 다른 프로그램과 설정을 두고 다투면 끝없이 다시 열 수 있어서, 10초에 네 번까지만
            self.reopened.retain(|t| t.elapsed() < Duration::from_secs(10));
            self.reopened.push(Instant::now());
            if self.reopened.len() > 4 {
                self.halt();
                self.run = Running::None;
                self.err = "소리 장치 설정이 계속 바뀌고 있어요. 다른 녹음 프로그램을 끄고 '장치 다시 찾기'를 눌러 주세요.".into();
            } else {
                self.open();
            }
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
        c.n_cap.store(0, Release);
        c.in_mask.store(self.cfg.in_mask, Relaxed);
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
        self.caps();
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
            Cmd::Guide(mut g, title) => {
                // 다시 보내지 않은 트랙은 지금 가진 것에서 찾아 씀
                if g.stems.iter().any(|s| s.ch == 0) {
                    let old = self.core.guide.load();
                    g.stems = Arc::new(g.stems.iter().filter_map(|s| if s.ch > 0 { Some(s.clone()) } else { old.stems.iter().find(|o| o.id == s.id).cloned() }).collect());
                }
                if !matches!(self.phase, Phase::Idle) {
                    self.halt();
                }
                self.core.guide.store(Arc::new(g));
                self.title = title;
                self.remix();
                self.state();
            }
            Cmd::Talk(x) => {
                if let Some(t) = self.talk.as_mut() {
                    t.push_slice(&x);
                }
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
                if !matches!(self.phase, Phase::Rec { .. } | Phase::Tail { .. }) {
                    self.set_inputs(vec![]); // 새로 연결한 스튜디오가 다시 알려 줌
                }
                // 못 받았다고 볼 수 있는 것(받았다는 답이 없던 것)을 다시 보냄
                self.takes.iter_mut().for_each(|t| t.sent = false);
                self.state();
                self.send_takes();
            }
            Cmd::StudioGone => {
                self.gone_since = Some(Instant::now());
                self.core.air_on.store(false, Release);
                self.state();
            }
        }
    }

    fn json(&mut self, v: &Value) {
        let busy = matches!(self.phase, Phase::Rec { .. } | Phase::Tail { .. } | Phase::Latency { .. });
        let num = |k: &str| v[k].as_f64().filter(|x| x.is_finite());
        match v["t"].as_str().unwrap_or("") {
            "state" => self.state(),
            "midi_test" if self.fake && busy => {
                let b: Vec<u8> = v["m"].as_array().map(|a| a.iter().filter_map(|x| x.as_u64().map(|x| x as u8)).collect()).unwrap_or_default();
                midi_in(&self.core, &self.midi, &b);
            }
            // 트랙마다의 크기 (재생하거나 녹음하는 중에도 바로 바뀜)
            "mix" => {
                for i in 0..STEMS {
                    let v = v["g"][i].as_f64().unwrap_or(0.0).clamp(0.0, 4.0);
                    rt::set_f32(&self.core.stem_g[i], v as f32);
                }
            }
            // 트랙마다의 리버브와 딜레이. 듣기용이라 녹음 파일에는 안 들어감
            "fx" => {
                let u = |x: &Value, hi: f64| x.as_f64().filter(|x| x.is_finite()).unwrap_or(0.0).clamp(0.0, hi) as f32;
                let pair = |x: &Value| (u(&x[0], 1.0), u(&x[1], 1.0));
                self.core.fx.store(Arc::new(FxSet {
                    send: std::array::from_fn(|i| pair(&v["send"][i])),
                    me: pair(&v["me"]),
                    kind: v["kind"].as_u64().unwrap_or(2).min(4) as u8,
                    time: (u(&v["time"], crate::fx::MAX_SEC) as f64 * self.sr as f64) as usize,
                    fb: u(&v["fb"], 0.8),
                }));
            }
            "air" => self.core.air_on.store(v["on"] == true && self.room.is_some(), Release),
            "file" => self.file_part(v["i"].as_u64().unwrap_or(99) as usize, v["off"].as_u64().unwrap_or(0)),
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
            "inputs" => {
                let mut l: Vec<u8> = vec![];
                for c in v["chs"].as_array().into_iter().flatten().filter_map(|x| x.as_u64()).filter(|c| *c < 64) {
                    if l.len() < MAX_CH && !l.contains(&(c as u8)) {
                        l.push(c as u8);
                    }
                }
                self.set_inputs(l);
                self.state();
            }
            #[cfg(target_os = "macos")]
            "mic_settings" => {
                let _ = std::process::Command::new("open").arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone").spawn();
            }
            "room_open" => match serde_json::from_value::<Vec<Track>>(v["tracks"].clone()) {
                Ok(t) => self.open_room(v["title"].as_str().unwrap_or(""), t),
                Err(_) => self.say("트랙 설정을 읽지 못했어요."),
            },
            "room_close" => self.close_room(),
            "take_on" => {
                if let Some(r) = self.room.as_mut() {
                    if let Some(t) = r.takes.iter_mut().find(|t| Some(t.id) == v["id"].as_u64()) {
                        t.on = v["on"] == true;
                        r.save();
                    }
                }
                self.remix();
                self.room_state();
            }
            "take_trim" => {
                if let (Some(r), Some(id), Some(a), Some(b)) = (self.room.as_mut(), v["id"].as_u64(), num("a"), num("b")) {
                    r.trim(id, a, b);
                }
                self.remix();
                self.room_state();
            }
            "take_del" => {
                if let (Some(r), Some(id)) = (self.room.as_mut(), v["id"].as_u64()) {
                    r.delete(id);
                }
                self.remix();
                self.room_state();
            }
            "tempo" => {
                let g = self.core.guide.load();
                self.core.guide.store(Arc::new(Guide {
                    data: g.data.clone(),
                    me: g.me.clone(),
                    me_ch: g.me_ch,
                    midi: g.midi.clone(),
                    stems: g.stems.clone(),
                    frames: g.frames,
                    bpm: num("bpm").unwrap_or(g.bpm).clamp(20.0, 400.0),
                    first: num("first").unwrap_or(g.first),
                    bpb: v["bpb"].as_u64().map_or(g.bpb, |x| x.clamp(1, 12) as u32),
                }));
                self.state();
            }
            "export" => self.export(),
            "folder" => {
                if let Some(r) = &self.room {
                    #[cfg(windows)]
                    let _ = std::process::Command::new("explorer").arg(&r.dir).spawn();
                    #[cfg(target_os = "macos")]
                    let _ = std::process::Command::new("open").arg(&r.dir).spawn();
                    #[cfg(not(any(windows, target_os = "macos")))]
                    let _ = &r.dir;
                }
            }
            "midi_test" if self.fake => {
                let b: Vec<u8> = v["m"].as_array().map(|a| a.iter().filter_map(|x| x.as_u64().map(|x| x as u8)).collect()).unwrap_or_default();
                midi_in(&self.core, &self.midi, &b);
            }
            "scan" => {
                self.halt();
                self.scan();
                self.open();
                self.open_midi();
                self.state();
            }
            "set" => {
                let old_midi = self.cfg.midi.clone();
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
                    c.tone = c.tone.min(3);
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
                    if old_midi != self.cfg.midi {
                        self.open_midi();
                    }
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
            "multi":MAX_CH,"inputs":self.inputs,"os":std::env::consts::OS,"mic_off":self.mic_off,
            "phase":self.phase_name(),"cursor":self.cursor,"midis":self.midi_names,"room":self.room.as_ref().map(|r| &r.title),"studio":self.hub.has_studio(),"unsent":self.takes.len()
        }));
    }
    fn tick(&self) {
        let c = &self.core;
        let lv = f32::from_bits(c.level.swap(0, Relaxed));
        self.hub.all(&json!({
            "t":"tick","pos":c.pos_secs() - if self.core.playing.load(Acquire) { c.out_lat_us.load(Relaxed) as f64 / 1e6 } else { 0.0 },
            "phase":self.phase_name(),"lv":lv,"in_ms":c.in_lat_us.load(Relaxed) as f64 / 1000.0,"out_ms":c.out_lat_us.load(Relaxed) as f64 / 1000.0,
            "lvs":(0..c.n_cap.load(Relaxed) as usize).map(|k| (f32::from_bits(c.cap_lv[k].swap(0, Relaxed)) * 1000.0).round() / 1000.0).collect::<Vec<_>>(),
            "midi":self.midi.lock().count,"snd":tone::ready(self.cfg.tone),"tlv":(f32::from_bits(c.talk_lv.swap(0, Relaxed)) * 1000.0).round() / 1000.0
        }));
    }
}

/// 미디 건반에서 온 메시지 하나
fn midi_in(core: &rt::Core, to: &Mutex<MidiIn>, b: &[u8]) {
    if b.is_empty() || !(0x80..0xf0).contains(&b[0]) {
        return;
    }
    let m = [b[0], b.get(1).copied().unwrap_or(0), b.get(2).copied().unwrap_or(0)];
    let at = core.heard_now();
    let mut t = to.lock();
    t.count = t.count.wrapping_add(1);
    if let Some(o) = t.out.as_mut() {
        let _ = o.try_push(m);
    }
    if core.recording.load(Acquire) {
        if let Some(p) = at {
            t.rec.push((p, m));
        }
    }
}

/// 녹음 앞 예비 카운트의 시작과 끝. 늘 마디 첫 박에서 시작해 딱 한 마디를 세고 마디 첫 박에서 끝나요 (홈페이지 room-kit.js의 lead 와 같은 규칙).
/// a 가 마디 중간이면 그 마디 앞에서 세고, a 까지는 곡이 이어서 나와요. 곡 맨 앞(1마디 전)이면 1마디 바로 앞을 세요
pub(crate) fn lead_in(a: f64, first: f64, bar: f64) -> (f64, f64) {
    const NEAR: f64 = 0.03;
    let to = if a < first - NEAR && first <= bar + NEAR { first } else { first + ((a - first + NEAR) / bar).floor() * bar };
    let to = if to < -NEAR { to + bar } else { to }; // 곡이 시작하기 전에 카운트가 끝나 버리지 않게
    ((to - bar).min(a), to)
}

#[cfg(test)]
mod tests {
    use super::lead_in;
    #[test]
    fn count_in_is_one_whole_bar_from_a_downbeat() {
        for (a, first, from, to) in [
            (0.0, 0.0, -2.0, 0.0),
            (4.0, 0.0, 2.0, 4.0),
            (5.2, 0.0, 2.0, 4.0),  // 마디 중간
            (0.0, 0.7, -1.3, 0.7), // 음원이 1마디보다 먼저 시작
            (0.0, 2.0, 0.0, 2.0),
            (0.7, 0.7, -1.3, 0.7),
            (3.99, 0.0, 2.0, 4.0), // 반올림으로 살짝 앞
            (0.0, 5.0, -1.0, 1.0), // 1마디까지 길게 남은 음원
        ] {
            let r = lead_in(a, first, 2.0);
            assert!((r.0 - from).abs() < 1e-9 && (r.1 - to).abs() < 1e-9, "{a} {first}: {r:?}");
            assert!(r.0 <= a);
        }
    }
}
