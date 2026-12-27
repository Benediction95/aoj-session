//! 오디오 콜백 안에서 도는 부분. 잠금 없이 원자값과 링버퍼만 써요.
//!
//! 시간 맞추기 원리
//! - 출력 콜백마다 "이 버퍼 첫 표본이 스피커로 나가는 시각"과 그 출력 표본 번호를 적어 둬요.
//! - 입력 콜백은 "이 버퍼 첫 표본이 들어온 시각"을 받아서, 그 시각에 들리던 출력 표본 번호를 계산해요.
//! - 연주자는 들리는 소리에 맞춰 치니까, 녹음 표본 j 는 그 순간 들리던 가이드 위치와 같은 박자예요.
//! - 지연 측정(루프백)으로 드라이버가 알려 주는 시각의 오차를 따로 재서 더해요.

use crate::reverb::Reverb;
use crate::tone::Synth;
use arc_swap::ArcSwap;
use parking_lot::Mutex;
use ringbuf::traits::{Consumer, Observer, Producer};
use ringbuf::{HeapCons, HeapProd};
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU32, AtomicU64, AtomicU8, Ordering::*};
use std::sync::Arc;

pub const LT_N: i64 = 5;
pub const LT_STEP: f64 = 0.4;

/// 멀티트랙 하나. 크기와 음소거는 Core.stem_g 로 바로 바뀜
pub struct Stem {
    pub id: u32,
    /// 1 모노, 2 스테레오 (0 = 전에 받은 것을 그대로 씀)
    pub ch: usize,
    pub d: Vec<i16>,
}
pub const STEMS: usize = 24;

pub struct Guide {
    /// 스테레오로 번갈아 놓인 표본 (L R L R ...), 가이드 0초 = 스튜디오 타임라인 0초
    pub data: Arc<Vec<f32>>,
    /// 전에 녹음한 내 악기 (me_ch 채널이 번갈아 놓임, 없으면 빈 칸). 다시 녹음하는 구간에서는 들리지 않아요
    pub me: Arc<Vec<f32>>,
    pub me_ch: usize,
    pub stems: Arc<Vec<Arc<Stem>>>,
    /// 녹음한 미디 (가이드 위치 표본, 메시지). 시간 순서
    pub midi: Arc<Vec<(i64, [u8; 3])>>,
    pub frames: u64,
    pub bpm: f64,
    pub first: f64,
    pub bpb: u32,
}
impl Guide {
    pub fn empty() -> Self {
        Guide { data: Arc::default(), me: Arc::default(), me_ch: 1, midi: Arc::default(), stems: Arc::default(), frames: 0, bpm: 120.0, first: 0.0, bpb: 4 }
    }
    /// 가이드 위치 g 의 소리 (다시 녹음하는 구간이면 전에 녹음한 것은 뺌)
    #[inline]
    fn at(&self, g: i64, off: (i64, i64)) -> (f32, f32) {
        if g < 0 || g as u64 >= self.frames {
            return (0.0, 0.0);
        }
        let k = g as usize * 2;
        let (mut l, mut r) = self.data.get(k..k + 2).map_or((0.0, 0.0), |v| (v[0], v[1]));
        if !(g >= off.0 && g < off.1) {
            let k = g as usize * self.me_ch;
            if let (Some(a), Some(b)) = (self.me.get(k), self.me.get(k + self.me_ch - 1)) {
                l += a;
                r += b;
            }
        }
        (l, r)
    }
    /// 멀티트랙을 섞음. now 는 뚝 소리가 안 나게 to 로 천천히 따라감
    #[inline]
    fn mix(&self, g: i64, now: &mut [f32; STEMS], to: &[f32; STEMS]) -> (f32, f32) {
        let (mut l, mut r) = (0.0, 0.0);
        if g < 0 {
            return (l, r);
        }
        for (i, s) in self.stems.iter().enumerate().take(STEMS) {
            now[i] += (to[i] - now[i]) * 0.004;
            if now[i] < 1e-4 {
                continue;
            }
            let k = g as usize * s.ch;
            if let (Some(a), Some(b)) = (s.d.get(k), s.d.get(k + s.ch - 1)) {
                let v = now[i] / 32768.0;
                l += *a as f32 * v;
                r += *b as f32 * v;
            }
        }
        (l, r)
    }
    /// 시작 전 박자 딸깍 (가이드 위치 g)
    #[inline]
    fn click(&self, g: i64, sr: f64) -> f32 {
        let beat = if self.bpm > 0.0 { sr * 60.0 / self.bpm } else { sr * 0.5 };
        let rel = (g - (self.first * sr) as i64) as f64;
        let ph = rel.rem_euclid(beat);
        if ph >= sr * 0.03 {
            return 0.0;
        }
        let acc = ((rel / beat).floor() as i64).rem_euclid(self.bpb.max(1) as i64) == 0;
        let env = (1.0 - ph / (sr * 0.03)) as f32;
        (2.0 * std::f64::consts::PI * if acc { 1500.0 } else { 1000.0 } * ph / sr).sin() as f32 * env * 0.45
    }
}

#[derive(Default)]
pub struct TimeRef {
    pub time: f64,
    pub frame: u64,
    pub valid: bool,
}

pub struct Core {
    pub sr: AtomicU32,
    pub guide: ArcSwap<Guide>,
    pub playing: AtomicBool,
    pub recording: AtomicBool,
    pub rec_first: AtomicBool,
    /// 녹음 첫 표본의 가이드 위치 (표본 단위, 보정 전)
    pub rec_t0: AtomicI64,
    pub play_start_out: AtomicU64,
    pub play_start_guide: AtomicI64,
    pub out_frames: AtomicU64,
    pub stop_at: AtomicI64,
    pub stop_req: AtomicBool,
    pub end_req: AtomicBool,
    /// 시작 전 박자: 이 가이드 위치 구간에서 딸깍 소리를 넣어요
    pub ci_from: AtomicI64,
    pub ci_to: AtomicI64,
    /// 이 가이드 위치 구간에서는 전에 녹음한 내 악기를 끔 (녹음 중)
    pub me_off_from: AtomicI64,
    pub me_off_to: AtomicI64,
    pub monitor: AtomicU8,
    pub rv_kind: AtomicU8,
    pub rv_amt: AtomicU32,
    pub in_gain: AtomicU32,
    pub out_gain: AtomicU32,
    pub level: AtomicU32,
    /// 녹음할 입력 번호 (비트마다 한 채널)
    pub in_mask: AtomicU64,
    pub out_pair: AtomicU32,
    pub out_ref: Mutex<TimeRef>,
    /// 지연 측정 보정값 (표본)
    pub corr: AtomicI64,
    /// 드라이버가 알려 주는 입력·출력 지연 (마이크로초)
    pub in_lat_us: AtomicU32,
    pub out_lat_us: AtomicU32,
    /// 지연 측정: 첫 딸깍을 낼 출력 표본 번호 (-1 이면 안 함). LT_STEP 초 간격으로 LT_N 번
    pub lt_start: AtomicI64,
    /// 녹음 첫 표본이 들어온 순간 들리던 출력 표본 번호
    pub rec_out0: AtomicI64,
    /// 레코딩 룸: 따로 녹음할 입력 번호들. n_cap 이 0 이면 in_mask 를 모노로 녹음
    pub n_cap: AtomicU32,
    pub cap: [AtomicU8; 32],
    /// 섞을 때 자리 (0 가운데, 1 왼쪽, 2 오른쪽)
    pub cap_pan: [AtomicU8; 32],
    pub cap_lv: [AtomicU32; 32],
    /// 말하기용 입력 번호 (녹음에는 안 들어가고 상대에게만 들림). 255 = 없음
    pub talk_in: AtomicU8,
    pub talk_lv: AtomicU32,
    pub stem_g: [AtomicU32; STEMS],
    /// 상대방에게 보낼 소리(가이드 + 연주)를 만들지
    pub air_on: AtomicBool,
    pub air_gain: AtomicU32,
    pub talk_gain: AtomicU32,
    /// 건반 소리 기록 (출력 표본 번호로 찾음). 보낼 소리를 만들 때 연주자가 들은 순간에 맞춰 꺼냄
    pub syn_hist: Box<[AtomicU32]>,
    pub syn_on: AtomicBool,
    pub tone: AtomicU8,
    /// 시계 맞추기: 출력 표본 0 이 만들어진 시각(초, EPOCH 기준)의 추정값
    pub clk: AtomicU64,
}

pub const HIST: usize = 1 << 16;
fn epoch() -> std::time::Instant {
    static E: std::sync::OnceLock<std::time::Instant> = std::sync::OnceLock::new();
    *E.get_or_init(std::time::Instant::now)
}

#[inline]
fn f32a(a: &AtomicU32) -> f32 {
    f32::from_bits(a.load(Relaxed))
}
pub fn set_f32(a: &AtomicU32, v: f32) {
    a.store(v.to_bits(), Relaxed)
}

impl Core {
    pub fn new() -> Arc<Self> {
        Arc::new(Core {
            sr: AtomicU32::new(48000),
            guide: ArcSwap::from_pointee(Guide::empty()),
            playing: AtomicBool::new(false),
            recording: AtomicBool::new(false),
            rec_first: AtomicBool::new(false),
            rec_t0: AtomicI64::new(0),
            play_start_out: AtomicU64::new(0),
            play_start_guide: AtomicI64::new(0),
            out_frames: AtomicU64::new(0),
            stop_at: AtomicI64::new(-1),
            stop_req: AtomicBool::new(false),
            end_req: AtomicBool::new(false),
            ci_from: AtomicI64::new(0),
            ci_to: AtomicI64::new(0),
            me_off_from: AtomicI64::new(0),
            me_off_to: AtomicI64::new(0),
            monitor: AtomicU8::new(1),
            rv_kind: AtomicU8::new(2),
            rv_amt: AtomicU32::new(0.3f32.to_bits()),
            in_gain: AtomicU32::new(1.0f32.to_bits()),
            out_gain: AtomicU32::new(1.0f32.to_bits()),
            level: AtomicU32::new(0),
            in_mask: AtomicU64::new(1),
            out_pair: AtomicU32::new(0),
            out_ref: Mutex::new(TimeRef::default()),
            corr: AtomicI64::new(0),
            in_lat_us: AtomicU32::new(0),
            out_lat_us: AtomicU32::new(0),
            lt_start: AtomicI64::new(-1),
            rec_out0: AtomicI64::new(0),
            n_cap: AtomicU32::new(0),
            cap: Default::default(),
            cap_pan: Default::default(),
            cap_lv: Default::default(),
            talk_in: AtomicU8::new(255),
            talk_lv: AtomicU32::new(0),
            stem_g: Default::default(),
            air_on: AtomicBool::new(false),
            air_gain: AtomicU32::new(1.0f32.to_bits()),
            talk_gain: AtomicU32::new(1.0f32.to_bits()),
            syn_hist: (0..HIST * 2).map(|_| AtomicU32::new(0)).collect(),
            syn_on: AtomicBool::new(false),
            tone: AtomicU8::new(0),
            clk: AtomicU64::new(f64::MAX.to_bits()),
        })
    }

    /// 지금 들리는 출력 표본 번호 → 가이드 위치
    pub fn guide_pos_of_out(&self, out: i64) -> i64 {
        out - self.play_start_out.load(Acquire) as i64 + self.play_start_guide.load(Acquire)
    }

    /// 입력이 들어온 시각에 스피커로 나가던 출력 표본 번호 (드라이버 시각 기준)
    fn out_frame_at(&self, t: f64) -> Option<i64> {
        let r = self.out_ref.try_lock()?;
        if !r.valid {
            return None;
        }
        let sr = self.sr.load(Relaxed) as f64;
        Some(r.frame as i64 + ((t - r.time) * sr).round() as i64)
    }

    fn stem_gains(&self) -> [f32; STEMS] {
        std::array::from_fn(|i| f32a(&self.stem_g[i]))
    }
    /// 이 순간 들리던 가이드 위치(초). 미디 건반을 누른 시각을 곡 위치로 바꿀 때 씀
    pub fn heard_now(&self) -> Option<f64> {
        let off = f64::from_bits(self.clk.load(Relaxed));
        if off == f64::MAX || !self.playing.load(Acquire) {
            return None;
        }
        let sr = self.sr.load(Relaxed) as f64;
        let t = epoch().elapsed().as_secs_f64() - off - self.out_lat_us.load(Relaxed) as f64 / 1e6;
        Some(self.guide_pos_of_out((t * sr) as i64) as f64 / sr)
    }
    /// 출력 콜백이 불린 시각으로 시계를 맞춤. 콜백은 늦을 수는 있어도 빠를 수는 없어서, 가장 빠른 것을 따라감
    fn sync_clock(&self, base: u64, sr: f64) {
        let new = epoch().elapsed().as_secs_f64() - base as f64 / sr;
        let old = f64::from_bits(self.clk.load(Relaxed));
        let v = if new < old || new - old > 0.2 { new } else { old + (new - old) * 0.002 };
        self.clk.store(v.to_bits(), Relaxed);
    }

    /// 지금 들리는 재생 위치(초). 엔진 쓰레드가 화면에 보낼 때 씀
    pub fn pos_secs(&self) -> f64 {
        let sr = self.sr.load(Relaxed) as f64;
        if !self.playing.load(Acquire) {
            return self.play_start_guide.load(Acquire) as f64 / sr;
        }
        self.guide_pos_of_out(self.out_frames.load(Acquire) as i64) as f64 / sr
    }
}

/// 출력 콜백 쪽 상태 (콜백 하나가 혼자 가짐)
pub struct OutState {
    pub mon: HeapCons<f32>,
    pub rv: Reverb,
    pub mon_buf: Vec<f32>,
    /// 디렉터 목소리. 조금 모인 뒤부터 내보내서 끊기지 않게 함
    pub talk: HeapCons<f32>,
    pub talking: bool,
    pub midi: HeapCons<[u8; 3]>,
    pub syn: Synth,
    /// 녹음한 미디를 다시 들려주는 소리
    pub pb: Player,
    pub sg: [f32; STEMS],
}

/// 입력 콜백 쪽 상태
pub struct InState {
    pub mon: HeapProd<f32>,
    pub rec: HeapProd<f32>,
    pub mono: Vec<f32>,
    pub air: HeapProd<f32>,
    pub tmp: Vec<f32>,
    /// 다음 버퍼 첫 표본이 들릴 출력 번호 (시각을 못 읽었을 때 이어서 씀)
    pub next_out: i64,
    pub sg: [f32; STEMS],
}

/// interleaved 출력 버퍼를 채움. playback_time = 첫 표본이 스피커로 나가는 시각(초)
/// 녹음한 미디를 곡 위치에 맞춰 연주
pub struct Player {
    pub syn: Synth,
    i: usize,
    from: Option<u64>,
    seen: usize,
}
impl Player {
    pub fn new(sr: u32) -> Self {
        Player { syn: Synth::new(sr), i: 0, from: None, seen: 0 }
    }
    /// 새로 재생하거나 멈추면 자리를 다시 잡음. 그 자리에서 이미 눌려 있던 음은 바로 이어서 냄
    fn sync(&mut self, from: Option<u64>, start: i64, g: &Guide) {
        let id = Arc::as_ptr(&g.midi) as usize;
        if from == self.from && id == self.seen {
            return;
        }
        (self.from, self.seen) = (from, id);
        self.syn.cut();
        if from.is_none() {
            return;
        }
        self.i = g.midi.partition_point(|e| e.0 < start);
        let mut on = [0u8; 128];
        let mut pedal = 0;
        for (_, m) in &g.midi[..self.i] {
            match m[0] & 0xf0 {
                0x90 => on[(m[1] & 127) as usize] = m[2],
                0x80 => on[(m[1] & 127) as usize] = 0,
                0xb0 if m[1] == 64 => pedal = m[2],
                0xb0 if m[1] == 1 || m[1] == 11 => self.syn.event(*m),
                _ => {}
            }
        }
        self.syn.event([0xb0, 64, pedal]);
        for (n, v) in on.iter().enumerate().filter(|x| *x.1 > 0) {
            self.syn.event([0x90, n as u8, *v]);
        }
    }
    /// 다시 녹음하는 구간에서는 전에 친 음을 내지 않음
    #[inline]
    fn step(&mut self, g: i64, off: (i64, i64), gd: &Guide) {
        let mute = g >= off.0 && g < off.1;
        if mute && g == off.0 {
            self.syn.off();
        }
        while let Some((_, m)) = gd.midi.get(self.i).filter(|e| e.0 <= g) {
            if !(mute && (m[0] & 0xf0 == 0x90 || m[0] & 0xf0 == 0xb0)) {
                self.syn.event(*m);
            }
            self.i += 1;
        }
    }
}

pub fn process_output(core: &Core, st: &mut OutState, out: &mut [f32], channels: usize, playback_time: f64) {
    let frames = out.len() / channels.max(1);
    let base = core.out_frames.load(Acquire);
    if let Some(mut r) = core.out_ref.try_lock() {
        r.time = playback_time;
        r.frame = base;
        r.valid = true;
    }
    let sr = core.sr.load(Relaxed) as f64;
    core.sync_clock(base, sr);
    while let Some(m) = st.midi.try_pop() {
        st.syn.event(m);
    }
    let syn_on = core.syn_on.load(Relaxed);
    let tone = core.tone.load(Relaxed);
    st.syn.set_tone(tone);
    st.pb.syn.set_tone(tone);
    let guide = core.guide.load();
    let sg = core.stem_gains();
    let playing = core.playing.load(Acquire);
    let stop_at = core.stop_at.load(Acquire);
    let start_g = core.play_start_guide.load(Acquire);
    let (ci_from, ci_to) = (core.ci_from.load(Acquire), core.ci_to.load(Acquire));
    let mode = if core.lt_start.load(Acquire) >= 0 { 0 } else { core.monitor.load(Relaxed) };
    let amt = f32a(&core.rv_amt);
    let gain = f32a(&core.in_gain);
    let og = f32a(&core.out_gain);
    st.rv.set_kind(core.rv_kind.load(Relaxed));
    let pair = (core.out_pair.load(Relaxed) as usize) * 2;
    let (lc, rc) = (pair.min(channels - 1), (pair + 1).min(channels - 1));

    // 모니터 소리: 입력에서 쌓인 만큼 꺼냄. 너무 많이 쌓이면 버려서 늦어지지 않게 함
    let avail = st.mon.occupied_len();
    if avail > frames * 3 {
        st.mon.skip(avail - frames);
    }
    st.mon_buf.clear();
    st.mon_buf.resize(frames, 0.0);
    let got = st.mon.pop_slice(&mut st.mon_buf);
    for v in st.mon_buf[got..].iter_mut() {
        *v = 0.0;
    }

    let tg = f32a(&core.talk_gain);
    let have = st.talk.occupied_len();
    if have > (sr * 0.2) as usize {
        st.talk.skip(have - (sr * 0.06) as usize);
    }
    if !st.talking && have >= (sr * 0.045) as usize {
        st.talking = true;
    }
    let lt = core.lt_start.load(Acquire);
    let lt_step = (sr * LT_STEP) as i64;
    let me_off = (core.me_off_from.load(Acquire), core.me_off_to.load(Acquire));
    st.pb.sync(playing.then(|| core.play_start_out.load(Acquire)), start_g, &guide);
    for i in 0..frames {
        let mut l = 0.0f32;
        let mut r = 0.0f32;
        if playing {
            let g = core.guide_pos_of_out((base + i as u64) as i64);
            if syn_on && g >= start_g {
                st.pb.step(g, me_off, &guide);
            }
            if g >= start_g && g >= 0 && (g as u64) < guide.frames {
                (l, r) = guide.at(g, me_off);
                let s = guide.mix(g, &mut st.sg, &sg);
                l += s.0;
                r += s.1;
            } else if g >= 0 && guide.frames > 0 && g as u64 >= guide.frames {
                core.end_req.store(true, Release);
            }
            if stop_at >= 0 && g >= stop_at {
                core.stop_req.store(true, Release);
            }
            // 시작 전 박자 딸깍
            if g >= ci_from && g < ci_to {
                let s = guide.click(g, sr);
                l += s;
                r += s;
            }
        }
        // 지연 측정 딸깍 (1ms 짜리 네모 소리). 이때는 내 소리 듣기를 꺼서 되먹임을 막음
        if lt >= 0 {
            let d = (base + i as u64) as i64 - lt;
            if d >= 0 && d / lt_step < LT_N && d % lt_step < sr as i64 / 1000 {
                l += 0.8;
                r += 0.8;
            }
        }
        let m = st.mon_buf[i] * gain;
        if mode == 2 {
            l += m;
            r += m;
        }
        if mode >= 1 && amt > 0.0 {
            let (wl, wr) = st.rv.process(m);
            l += wl * amt * 3.0;
            r += wr * amt * 3.0;
        }
        let (sl, sr2) = if syn_on {
            let (a, b) = (st.syn.next(), st.pb.syn.next());
            (a.0 + b.0, a.1 + b.1)
        } else {
            (0.0, 0.0)
        };
        let hk = ((base as usize + i) & (HIST - 1)) * 2;
        core.syn_hist[hk].store(sl.to_bits(), Relaxed);
        core.syn_hist[hk + 1].store(sr2.to_bits(), Relaxed);
        l += sl;
        r += sr2;
        if st.talking {
            match st.talk.try_pop() {
                Some(v) if lt < 0 => {
                    l += v * tg;
                    r += v * tg;
                }
                Some(_) => {}
                None => st.talking = false,
            }
        }
        let o = i * channels;
        for c in 0..channels {
            out[o + c] = 0.0;
        }
        out[o + lc] = (l * og).clamp(-1.0, 1.0);
        if rc != lc {
            out[o + rc] = (r * og).clamp(-1.0, 1.0);
        }
    }
    core.out_frames.store(base + frames as u64, Release);
}

/// interleaved 입력 버퍼를 받음. capture_time = 첫 표본이 들어온 시각(초)
pub fn process_input(core: &Core, st: &mut InState, inp: &[f32], channels: usize, capture_time: f64) {
    let frames = inp.len() / channels.max(1);
    st.mono.clear();
    let mut peak = 0.0f32;
    {
        let mask = core.in_mask.load(Relaxed);
        let used = (0..channels.min(64)).filter(|c| mask >> c & 1 == 1).count().max(1);
        // 따로 녹음할 때 이 소리는 듣기에만 쓰여서, 마이크가 많아도 너무 작아지지 않게 섞음
        let k = if core.n_cap.load(Relaxed) > 1 { 1.0 / (used as f32).sqrt() } else { 1.0 / used as f32 };
        for f in 0..frames {
            let mut s = 0.0;
            for c in 0..channels.min(64) {
                if mask >> c & 1 == 1 {
                    s += inp[f * channels + c];
                }
            }
            s *= k;
            peak = peak.max(s.abs());
            st.mono.push(s);
        }
    }
    let prev = f32::from_bits(core.level.load(Relaxed));
    set_f32(&core.level, peak.max(prev));
    let _ = st.mon.push_slice(&st.mono);

    let n = (core.n_cap.load(Relaxed) as usize).min(32);
    let heard = core.out_frame_at(capture_time).unwrap_or(st.next_out);
    st.next_out = heard + frames as i64;
    if n > 0 {
        for k in 0..n {
            let c = core.cap[k].load(Relaxed) as usize;
            let p = if c < channels { (0..frames).fold(0.0f32, |m, f| m.max(inp[f * channels + c].abs())) } else { 0.0 };
            set_f32(&core.cap_lv[k], p.max(f32a(&core.cap_lv[k])));
        }
    }
    let tk = core.talk_in.load(Relaxed) as usize;
    if tk < channels {
        let p = (0..frames).fold(f32a(&core.talk_lv), |m, f| m.max(inp[f * channels + tk].abs()));
        set_f32(&core.talk_lv, p);
    }
    // 녹음하는 입력이면 이미 섞여 있으니 또 더하지 않음
    let tk = if (0..n).any(|k| core.cap[k].load(Relaxed) as usize == tk) { usize::MAX } else { tk };
    if core.air_on.load(Relaxed) {
        // 연주자가 들은 대로: 이 소리가 들어온 순간 들리던 가이드 위치에 맞춰 섞음
        let guide = core.guide.load();
        let sg = core.stem_gains();
        let sr = core.sr.load(Relaxed) as f64;
        let playing = core.playing.load(Acquire);
        let g0 = core.guide_pos_of_out(heard - core.corr.load(Relaxed));
        let start = core.play_start_guide.load(Acquire);
        let (cf, ct) = (core.ci_from.load(Acquire), core.ci_to.load(Acquire));
        let off = (core.me_off_from.load(Acquire), core.me_off_to.load(Acquire));
        let ag = f32a(&core.air_gain);
        st.tmp.clear();
        for f in 0..frames {
            let (mut l, mut r) = (0.0, 0.0);
            if playing {
                let g = g0 + f as i64;
                if g >= start {
                    (l, r) = guide.at(g, off);
                    let s = guide.mix(g, &mut st.sg, &sg);
                    l += s.0;
                    r += s.1;
                    if g >= cf && g < ct {
                        let s = guide.click(g, sr);
                        l += s;
                        r += s;
                    }
                }
            }
            let h = heard - core.corr.load(Relaxed) + f as i64;
            if h >= 0 {
                let k = (h as usize & (HIST - 1)) * 2;
                l += f32a(&core.syn_hist[k]);
                r += f32a(&core.syn_hist[k + 1]);
            }
            if n == 0 {
                l += st.mono[f] * ag;
                r += st.mono[f] * ag;
            }
            for k in 0..n {
                let c = core.cap[k].load(Relaxed) as usize;
                if c < channels {
                    let v = inp[f * channels + c] * ag;
                    match core.cap_pan[k].load(Relaxed) {
                        1 => l += v,
                        2 => r += v,
                        _ => {
                            l += v;
                            r += v;
                        }
                    }
                }
            }
            if tk < channels {
                l += inp[f * channels + tk];
                r += inp[f * channels + tk];
            }
            st.tmp.push(l.clamp(-1.0, 1.0));
            st.tmp.push(r.clamp(-1.0, 1.0));
        }
        let _ = st.air.push_slice(&st.tmp);
    }

    if core.recording.load(Acquire) {
        if core.rec_first.load(Acquire) {
            if let Some(o) = core.out_frame_at(capture_time) {
                core.rec_out0.store(o, Release);
                core.rec_t0.store(core.guide_pos_of_out(o), Release);
                core.rec_first.store(false, Release);
            } else {
                return; // 아직 출력 시각을 모르면 다음 버퍼부터 녹음
            }
        }
        if n == 0 {
            let _ = st.rec.push_slice(&st.mono);
        } else if st.rec.vacant_len() >= frames * n {
            // 채널이 어긋나지 않게 한 버퍼를 통째로만 넣음
            st.tmp.clear();
            for f in 0..frames {
                for k in 0..n {
                    let c = core.cap[k].load(Relaxed) as usize;
                    st.tmp.push(if c < channels { inp[f * channels + c] } else { 0.0 });
                }
            }
            let _ = st.rec.push_slice(&st.tmp);
        }
    }
}

/// 지연 측정 녹음에서 딸깍마다 들어온 위치를 찾아, 드라이버가 알려 준 시각과의 차이(표본)를 돌려줘요.
/// rec[j] 는 출력 표본 out0 + j 가 들리던 순간에 들어온 소리예요.
pub fn analyze_latency(rec: &[f32], out0: i64, lt_start: i64, sr: f64) -> Result<i64, &'static str> {
    let step = (sr * LT_STEP) as i64;
    let mut found = vec![];
    for n in 0..LT_N {
        let at = lt_start + n * step - out0;
        let from = at - (sr * 0.05) as i64;
        let to = at + (sr * 0.3) as i64;
        if from < 0 || to as usize > rec.len() {
            continue;
        }
        let w = &rec[from as usize..to as usize];
        let peak = w.iter().fold(0.0f32, |m, v| m.max(v.abs()));
        let mut sorted: Vec<f32> = w.iter().map(|v| v.abs()).collect();
        sorted.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        let floor = sorted[sorted.len() / 2];
        if peak < 0.004 || peak < floor * 8.0 {
            continue;
        }
        if let Some(i) = w.iter().position(|v| v.abs() > peak * 0.4) {
            found.push(from + i as i64 - at);
        }
    }
    if found.len() < 3 {
        return Err("측정 소리가 안 들어왔어요. 스피커 소리를 키우거나 출력과 입력을 선으로 이어 주세요.");
    }
    found.sort();
    let mid = found[found.len() / 2];
    let agree = found.iter().filter(|v| (**v - mid).abs() as f64 <= sr * 0.002).count();
    if agree < 3 {
        return Err("측정값이 고르지 않아요. 주변을 조용히 하고 다시 재 주세요.");
    }
    Ok(mid)
}

#[cfg(test)]
mod tests {
    use super::*;
    use ringbuf::{traits::Split, HeapRb};

    /// 가짜 장치: 출력을 hidden 표본만큼 늦게 입력으로 되돌려요. 드라이버는 reported 만큼만 알려 준다고 침.
    fn run(hidden: usize, count: usize, setup: impl Fn(&Core), chans: usize) -> (Arc<Core>, Vec<f32>, Vec<f32>) {
        let core = Core::new();
        setup(&core);
        let sr = 48000.0;
        let (mp, mc) = HeapRb::<f32>::new(8192).split();
        let (rp, mut rc) = HeapRb::<f32>::new(count + 1024).split();
        let (ap, mut ac) = HeapRb::<f32>::new(count * 2 + 4096).split();
        let mut os = OutState { mon: mc, rv: Reverb::new(48000), mon_buf: vec![], talk: HeapRb::new(16).split().1, talking: false, midi: HeapRb::new(16).split().1, syn: Synth::new(48000), pb: Player::new(48000), sg: [0.0; STEMS] };
        let mut is = InState { mon: mp, rec: rp, mono: vec![], air: ap, tmp: vec![], next_out: 0, sg: [0.0; STEMS] };
        let block = 64;
        let mut all_out: Vec<f32> = vec![0.0; hidden];
        let mut n = 0;
        while n < count {
            let t = n as f64 / sr;
            let mut out = vec![0.0f32; block * chans];
            process_output(&core, &mut os, &mut out, chans, t);
            all_out.extend(out.chunks(chans).map(|f| f[0]));
            let inp: Vec<f32> = (0..block).flat_map(|i| (0..chans).map(move |_| i)).map(|i| all_out[n + i]).collect();
            process_input(&core, &mut is, &inp, chans, t);
            n += block;
        }
        let mut rec = vec![0.0; count + 1024];
        let k = rc.pop_slice(&mut rec);
        rec.truncate(k);
        if core.air_on.load(Relaxed) {
            all_out = ac.pop_iter().step_by(2).collect(); // 보낸 소리의 왼쪽
        }
        (core, rec, all_out)
    }

    #[test]
    fn latency_is_measured() {
        for hidden in [0usize, 37, 512, 3000] {
            let (core, rec, _) = run(
                hidden,
                48000 * 3,
                |c| {
                    c.lt_start.store(9600, Release);
                    c.rec_first.store(true, Release);
                    c.recording.store(true, Release);
                },
                2,
            );
            let v = analyze_latency(&rec, core.rec_out0.load(Acquire), 9600, 48000.0).unwrap();
            assert_eq!(v, hidden as i64);
        }
    }

    #[test]
    fn silent_input_is_rejected() {
        assert!(analyze_latency(&vec![0.0; 48000 * 3], 0, 9600, 48000.0).is_err());
    }

    #[test]
    fn take_lines_up_with_guide() {
        // 가이드 1.0초에 임펄스. 들은 대로 되돌아온 녹음은 rec_t0 - corr 로 놓으면 정확히 1.0초에 와야 함
        let hidden = 250;
        let (core, rec, _) = run(
            hidden,
            48000 * 2,
            |c| {
                let mut d = vec![0.0f32; 48000 * 4];
                d[48000 * 2] = 1.0;
                d[48000 * 2 + 1] = 1.0;
                c.guide.store(Arc::new(Guide { data: Arc::new(d), me: Arc::default(), me_ch: 1, midi: Arc::default(), stems: Arc::default(), frames: 96000, bpm: 0.0, first: 0.0, bpb: 4 }));
                c.monitor.store(0, Release);
                c.play_start_guide.store(24000, Release);
                c.playing.store(true, Release);
                c.rec_first.store(true, Release);
                c.recording.store(true, Release);
            },
            2,
        );
        let j = rec.iter().position(|v| *v > 0.5).unwrap() as i64;
        assert_eq!(core.rec_t0.load(Acquire) - hidden as i64 + j, 48000);
    }

    #[test]
    fn my_old_take_is_silent_while_rerecording() {
        // 전에 녹음한 내 악기는 다시 녹음하는 구간(0.5~1.0초)에서만 안 들려야 함
        let (_, rec, _) = run(
            0,
            72000,
            |c| {
                c.guide.store(Arc::new(Guide { data: Arc::new(vec![0.0; 192000]), me: Arc::new(vec![0.5; 96000]), me_ch: 1, midi: Arc::default(), stems: Arc::default(), frames: 96000, bpm: 0.0, first: 0.0, bpb: 4 }));
                c.monitor.store(0, Release);
                c.me_off_from.store(24000, Release);
                c.me_off_to.store(48000, Release);
                c.playing.store(true, Release);
                c.rec_first.store(true, Release);
                c.recording.store(true, Release);
            },
            2,
        );
        assert!(rec[23999].abs() > 0.3 && rec[24000].abs() < 1e-6 && rec[47999].abs() < 1e-6 && rec[48000].abs() > 0.3);
    }

    #[test]
    fn channels_are_recorded_apart_and_sent_sound_lines_up() {
        // 두 채널을 따로 녹음하고, 보내는 소리에서는 가이드와 (늦게 들어온) 연주가 같은 자리에 있어야 함
        let hidden = 300;
        let mut d = vec![0.0f32; 96000 * 2];
        d[30000 * 2] = 0.4;
        d[30000 * 2 + 1] = 0.4;
        let (_, rec, air) = run(
            hidden,
            96000,
            |c| {
                c.guide.store(Arc::new(Guide { data: Arc::new(d.clone()), me: Arc::default(), me_ch: 1, midi: Arc::default(), stems: Arc::default(), frames: 96000, bpm: 0.0, first: 0.0, bpb: 4 }));
                c.monitor.store(0, Release);
                c.corr.store(hidden as i64, Release);
                c.n_cap.store(3, Release);
                c.cap[1].store(1, Release);
                c.cap[2].store(9, Release); // 없는 입력 번호는 조용해야 함
                c.cap_pan[0].store(1, Release);
                c.cap_pan[1].store(2, Release);
                c.air_on.store(true, Release);
                c.playing.store(true, Release);
                c.rec_first.store(true, Release);
                c.recording.store(true, Release);
            },
            2,
        );
        let f: Vec<&[f32]> = rec.chunks_exact(3).collect();
        let j = f.iter().position(|v| v[0] > 0.3).unwrap();
        assert_eq!(j, 30000 + hidden);
        assert!(f[j][1] > 0.3 && f[j][2] == 0.0);
        let hits: Vec<usize> = air.iter().enumerate().filter(|x| *x.1 > 0.3).map(|x| x.0).collect();
        assert_eq!(hits.len(), 1, "{hits:?}");
        assert!((air[hits[0]] - 0.8).abs() < 1e-3);
    }

    #[test]
    fn recorded_keys_play_at_their_place() {
        let ev = vec![(20000, [0x90, 69, 100]), (60000, [0x80, 69, 0])];
        for (from, off, want) in [(0, (0, 0), Some(20000)), (30000, (0, 0), Some(30000)), (0, (10000, 90000), None)] {
            let core = Core::new();
            core.sr.store(48000, Release);
            core.syn_on.store(true, Release);
            core.tone.store(crate::tone::ORGAN, Release);
            core.play_start_guide.store(from, Release);
            core.me_off_from.store(off.0, Release);
            core.me_off_to.store(off.1, Release);
            core.guide.store(Arc::new(Guide { data: Arc::new(vec![0.0; 192000]), me: Arc::default(), me_ch: 1, midi: Arc::new(ev.clone()), stems: Arc::default(), frames: 96000, bpm: 0.0, first: 0.0, bpb: 4 }));
            core.playing.store(true, Release);
            let mut os = OutState { mon: HeapRb::new(16).split().1, rv: Reverb::new(48000), mon_buf: vec![], talk: HeapRb::new(16).split().1, talking: false, midi: HeapRb::new(16).split().1, syn: Synth::new(48000), pb: Player::new(48000), sg: [0.0; STEMS] };
            let mut all = vec![];
            for k in 0..300 {
                let mut o = vec![0.0; 512];
                process_output(&core, &mut os, &mut o, 2, k as f64 * 256.0 / 48000.0);
                all.extend(o.chunks(2).map(|c| c[0]));
            }
            let hit = all.iter().position(|v| v.abs() > 0.003).map(|p| p as i64 + from);
            match want {
                Some(w) => assert!(hit.is_some_and(|h| (h - w).abs() < 400), "{hit:?} {w}"),
                None => assert_eq!(hit, None),
            }
        }
    }

    #[test]
    fn talk_input_is_heard_but_never_recorded() {
        for (cap, tk, want) in [(3, 1, 0.5), (3, 255, 0.0), (0, 0, 0.4)] {
            let (_, rec, air) = run(
                0,
                48000,
                |c| {
                    // 되돌아온 소리(0.4)가 두 입력에 똑같이 들어감. 3번은 없는 입력이라 녹음은 조용함
                    c.guide.store(Arc::new(Guide { data: Arc::new(vec![0.0; 96000]), me: Arc::default(), me_ch: 1, midi: Arc::default(), stems: Arc::default(), frames: 48000, bpm: 0.0, first: 0.0, bpb: 4 }));
                    c.monitor.store(0, Release);
                    c.lt_start.store(1000, Release);
                    c.n_cap.store(1, Release);
                    c.cap[0].store(cap, Release);
                    c.talk_in.store(tk, Release);
                    c.air_on.store(true, Release);
                    c.playing.store(true, Release);
                    c.rec_first.store(true, Release);
                    c.recording.store(true, Release);
                },
                2,
            );
            let pk = |x: &[f32]| x.iter().fold(0.0f32, |m, v| m.max(v.abs()));
            assert_eq!(pk(&air) > 0.0, want > 0.0, "{cap} {tk}");
            assert_eq!(pk(&rec) > 0.0, cap == 0);
        }
    }

    #[test]
    fn stems_mix_with_their_own_volume() {
        // 모노(0.5)와 스테레오(왼 0.25, 오른 -0.25) 트랙. 크기를 바꾸면 그대로 반영되고, 짧은 트랙 뒤는 조용함
        let q = |v: f32| (v * 32768.0) as i16;
        let g = Guide { data: Arc::default(), me: Arc::default(), me_ch: 1, midi: Arc::default(), frames: 96000, bpm: 0.0, first: 0.0, bpb: 4, stems: Arc::new(vec![Arc::new(Stem { id: 1, ch: 1, d: vec![q(0.5); 40000] }), Arc::new(Stem { id: 2, ch: 2, d: [q(0.25), q(-0.25)].repeat(96000) })]) };
        let mut now = [0.0; STEMS];
        let mut to = [0.0; STEMS];
        (to[0], to[1]) = (1.0, 2.0);
        let mut at = (0.0, 0.0);
        for k in 0..20000 {
            at = g.mix(k, &mut now, &to);
        }
        assert!((at.0 - 1.0).abs() < 1e-3 && at.1.abs() < 1e-3, "{at:?}");
        to[0] = 0.0;
        for k in 20000..40000 {
            at = g.mix(k, &mut now, &to);
        }
        assert!((at.0 - 0.5).abs() < 1e-3 && (at.1 + 0.5).abs() < 1e-3);
        to = [1.0; STEMS];
        for k in 60000..90000 {
            at = g.mix(k, &mut now, &to);
        }
        assert!((at.0 - 0.25).abs() < 1e-3);
        assert_eq!(g.at(5, (0, 0)), (0.0, 0.0));
    }
}
