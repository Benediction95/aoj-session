//! 오디오 콜백 안에서 도는 부분. 잠금 없이 원자값과 링버퍼만 써요.
//!
//! 시간 맞추기 원리
//! - 출력 콜백마다 "이 버퍼 첫 표본이 스피커로 나가는 시각"과 그 출력 표본 번호를 적어 둬요.
//! - 입력 콜백은 "이 버퍼 첫 표본이 들어온 시각"을 받아서, 그 시각에 들리던 출력 표본 번호를 계산해요.
//! - 연주자는 들리는 소리에 맞춰 치니까, 녹음 표본 j 는 그 순간 들리던 가이드 위치와 같은 박자예요.
//! - 지연 측정(루프백)으로 드라이버가 알려 주는 시각의 오차를 따로 재서 더해요.

use crate::reverb::Reverb;
use arc_swap::ArcSwap;
use parking_lot::Mutex;
use ringbuf::traits::{Consumer, Observer, Producer};
use ringbuf::{HeapCons, HeapProd};
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU32, AtomicU64, AtomicU8, Ordering::*};
use std::sync::Arc;

pub const LT_N: i64 = 5;
pub const LT_STEP: f64 = 0.4;

pub struct Guide {
    /// 스테레오로 번갈아 놓인 표본 (L R L R ...), 가이드 0초 = 스튜디오 타임라인 0초
    pub data: Vec<f32>,
    /// 전에 녹음한 내 악기 (모노, 없으면 빈 칸). 다시 녹음하는 구간에서는 들리지 않아요
    pub me: Vec<f32>,
    pub frames: u64,
    pub bpm: f64,
    pub first: f64,
    pub bpb: u32,
}
impl Guide {
    pub fn empty() -> Self {
        Guide { data: vec![], me: vec![], frames: 0, bpm: 120.0, first: 0.0, bpb: 4 }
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
}

/// 입력 콜백 쪽 상태
pub struct InState {
    pub mon: HeapProd<f32>,
    pub rec: HeapProd<f32>,
    pub mono: Vec<f32>,
}

/// interleaved 출력 버퍼를 채움. playback_time = 첫 표본이 스피커로 나가는 시각(초)
pub fn process_output(core: &Core, st: &mut OutState, out: &mut [f32], channels: usize, playback_time: f64) {
    let frames = out.len() / channels.max(1);
    let base = core.out_frames.load(Acquire);
    if let Some(mut r) = core.out_ref.try_lock() {
        r.time = playback_time;
        r.frame = base;
        r.valid = true;
    }
    let sr = core.sr.load(Relaxed) as f64;
    let guide = core.guide.load();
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

    let beat = if guide.bpm > 0.0 { sr * 60.0 / guide.bpm } else { sr * 0.5 };
    let first = (guide.first * sr) as i64;
    let lt = core.lt_start.load(Acquire);
    let lt_step = (sr * LT_STEP) as i64;
    let me_off = (core.me_off_from.load(Acquire), core.me_off_to.load(Acquire));
    for i in 0..frames {
        let mut l = 0.0f32;
        let mut r = 0.0f32;
        if playing {
            let g = core.guide_pos_of_out((base + i as u64) as i64);
            if g >= start_g && g >= 0 && (g as u64) < guide.frames {
                let k = g as usize * 2;
                l = guide.data[k];
                r = guide.data[k + 1];
                if !(g >= me_off.0 && g < me_off.1) {
                    if let Some(m) = guide.me.get(g as usize) {
                        l += m;
                        r += m;
                    }
                }
            } else if g >= 0 && guide.frames > 0 && g as u64 >= guide.frames {
                core.end_req.store(true, Release);
            }
            if stop_at >= 0 && g >= stop_at {
                core.stop_req.store(true, Release);
            }
            // 시작 전 박자 딸깍
            if g >= ci_from && g < ci_to {
                let rel = (g - first) as f64;
                let ph = rel.rem_euclid(beat);
                if ph < sr * 0.03 {
                    let bi = (rel / beat).floor() as i64;
                    let acc = bi.rem_euclid(guide.bpb.max(1) as i64) == 0;
                    let f = if acc { 1500.0 } else { 1000.0 };
                    let env = (1.0 - ph / (sr * 0.03)) as f32;
                    let s = (2.0 * std::f64::consts::PI * f * ph / sr).sin() as f32 * env * 0.45;
                    l += s;
                    r += s;
                }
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
        let k = 1.0 / used as f32;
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
        let _ = st.rec.push_slice(&st.mono);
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
        let mut os = OutState { mon: mc, rv: Reverb::new(48000), mon_buf: vec![] };
        let mut is = InState { mon: mp, rec: rp, mono: vec![] };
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
                c.guide.store(Arc::new(Guide { data: d, me: vec![], frames: 96000, bpm: 0.0, first: 0.0, bpb: 4 }));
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
                c.guide.store(Arc::new(Guide { data: vec![0.0; 192000], me: vec![0.5; 96000], frames: 96000, bpm: 0.0, first: 0.0, bpb: 4 }));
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
}
