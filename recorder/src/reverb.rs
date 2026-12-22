//! 듣기용 리버브 (Freeverb 방식). 오디오 콜백 안에서 바로 돌아가고, 마른 소리를 늦추지 않아요.

const COMB: [usize; 8] = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const ALLPASS: [usize; 4] = [556, 441, 341, 225];
const SPREAD: usize = 23;

struct Comb {
    buf: Vec<f32>,
    idx: usize,
    store: f32,
}
impl Comb {
    fn new(n: usize) -> Self {
        Comb { buf: vec![0.0; n.max(1)], idx: 0, store: 0.0 }
    }
    #[inline]
    fn process(&mut self, x: f32, fb: f32, damp: f32) -> f32 {
        let out = self.buf[self.idx];
        self.store = out * (1.0 - damp) + self.store * damp;
        self.buf[self.idx] = x + self.store * fb;
        self.idx += 1;
        if self.idx >= self.buf.len() {
            self.idx = 0;
        }
        out
    }
}

struct Allpass {
    buf: Vec<f32>,
    idx: usize,
}
impl Allpass {
    fn new(n: usize) -> Self {
        Allpass { buf: vec![0.0; n.max(1)], idx: 0 }
    }
    #[inline]
    fn process(&mut self, x: f32) -> f32 {
        let b = self.buf[self.idx];
        let out = b - x;
        self.buf[self.idx] = x + b * 0.5;
        self.idx += 1;
        if self.idx >= self.buf.len() {
            self.idx = 0;
        }
        out
    }
}

/// 리버브 종류: (방 크기, 고음 줄이기, 앞 늦춤 ms)
pub fn preset(kind: u8) -> (f32, f32, f32) {
    match kind {
        0 => (0.55, 0.50, 4.0),  // Room
        1 => (0.86, 0.35, 22.0), // Hall
        2 => (0.76, 0.15, 2.0),  // Plate
        3 => (0.70, 0.45, 10.0), // Chamber
        _ => (0.30, 0.60, 0.0),  // Ambience
    }
}

pub struct Reverb {
    combs: [Vec<Comb>; 2],
    alls: [Vec<Allpass>; 2],
    pre: Vec<f32>,
    pre_idx: usize,
    pre_len: usize,
    kind: u8,
    room: f32,
    damp: f32,
    sr: f32,
}

impl Reverb {
    pub fn new(sr: u32) -> Self {
        let k = sr as f32 / 44100.0;
        let mk = |off: usize| -> (Vec<Comb>, Vec<Allpass>) {
            (
                COMB.iter().map(|&n| Comb::new(((n + off) as f32 * k) as usize)).collect(),
                ALLPASS.iter().map(|&n| Allpass::new(((n + off) as f32 * k) as usize)).collect(),
            )
        };
        let (c0, a0) = mk(0);
        let (c1, a1) = mk(SPREAD);
        let mut r = Reverb {
            combs: [c0, c1],
            alls: [a0, a1],
            pre: vec![0.0; (sr as usize / 10).max(1)],
            pre_idx: 0,
            pre_len: 0,
            kind: 255,
            room: 0.0,
            damp: 0.0,
            sr: sr as f32,
        };
        r.set_kind(2);
        r
    }

    pub fn set_kind(&mut self, kind: u8) {
        if kind == self.kind {
            return;
        }
        let (room, damp, pre_ms) = preset(kind);
        self.kind = kind;
        self.room = room * 0.28 + 0.7;
        self.damp = damp * 0.4;
        self.pre_len = ((pre_ms / 1000.0) * self.sr) as usize;
        self.pre_len = self.pre_len.min(self.pre.len() - 1);
    }

    /// 한 표본을 넣으면 왼쪽·오른쪽 울림 소리를 돌려줘요.
    #[inline]
    pub fn process(&mut self, x: f32) -> (f32, f32) {
        let input = if self.pre_len > 0 {
            let n = self.pre.len();
            let read = (self.pre_idx + n - self.pre_len) % n;
            let d = self.pre[read];
            self.pre[self.pre_idx] = x;
            self.pre_idx = (self.pre_idx + 1) % n;
            d
        } else {
            x
        } * 0.015;
        let mut out = [0.0f32; 2];
        for ch in 0..2 {
            let mut acc = 0.0;
            for c in self.combs[ch].iter_mut() {
                acc += c.process(input, self.room, self.damp);
            }
            for a in self.alls[ch].iter_mut() {
                acc = a.process(acc);
            }
            out[ch] = acc;
        }
        (out[0], out[1])
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn tail_decays_and_is_finite() {
        let mut r = Reverb::new(48000);
        let (mut peak, mut late) = (0.0f32, 0.0f32);
        for i in 0..48000 * 3 {
            let x = if i == 0 { 1.0 } else { 0.0 };
            let (l, rr) = r.process(x);
            assert!(l.is_finite() && rr.is_finite());
            peak = peak.max(l.abs());
            if i > 48000 * 2 {
                late = late.max(l.abs());
            }
        }
        assert!(peak > 0.0);
        assert!(late < peak * 0.2, "tail should decay: {late} vs {peak}");
    }
}
