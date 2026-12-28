//! 레코딩 룸 트랙에 거는 리버브와 딜레이. 듣는 소리에만 더해지고 녹음 파일에는 들어가지 않아요.
//! 트랙마다 보내는 양만 다르고, 리버브와 딜레이는 하나씩을 함께 써요.
use crate::reverb::Reverb;
use crate::rt::{Sum, STEMS};

pub const MAX_SEC: f64 = 3.0;

#[derive(Clone, Debug)]
pub struct FxSet {
    /// 트랙마다 (리버브, 딜레이)
    pub send: [(f32, f32); STEMS],
    /// 내 녹음 (녹음해 둔 테이크와 지금 치는 소리)
    pub me: (f32, f32),
    pub kind: u8,
    /// 딜레이 간격 (표본)
    pub time: usize,
    pub fb: f32,
}
impl Default for FxSet {
    fn default() -> Self {
        FxSet { send: [(0.0, 0.0); STEMS], me: (0.0, 0.0), kind: 2, time: 0, fb: 0.0 }
    }
}
impl FxSet {
    fn any(&self) -> bool {
        self.me != (0.0, 0.0) || self.send.iter().any(|s| *s != (0.0, 0.0))
    }
}

pub struct Fx {
    rv: Reverb,
    buf: Vec<(f32, f32)>,
    i: usize,
    len: usize,
    lp: (f32, f32),
    k: f32,
    /// 간격을 바꿀 때 뚝 소리가 안 나게 잠깐 줄였다 키움
    gate: f32,
    /// 이펙트를 모두 끈 뒤 남은 울림을 들려줄 표본 수
    tail: u32,
    sr: u32,
}
impl Fx {
    pub fn new(sr: u32) -> Self {
        let n = (sr as f64 * MAX_SEC) as usize + 1;
        // 되풀이될수록 고음이 줄어드는 4.5kHz 필터
        let k = 1.0 - (-2.0 * std::f32::consts::PI * 4500.0 / sr as f32).exp();
        Fx { rv: Reverb::new(sr), buf: vec![(0.0, 0.0); n], i: 0, len: 0, lp: (0.0, 0.0), k, gate: 0.0, tail: 0, sr }
    }
    #[inline]
    pub fn step(&mut self, s: &Sum, set: &FxSet) -> (f32, f32) {
        if set.any() {
            self.tail = self.sr * 8;
        } else if self.tail == 0 {
            return (0.0, 0.0);
        } else {
            self.tail -= 1;
            if self.tail == 0 {
                self.buf.fill((0.0, 0.0));
                self.lp = (0.0, 0.0);
                self.rv = Reverb::new(self.sr);
                return (0.0, 0.0);
            }
        }
        self.rv.set_kind(set.kind);
        // 아주 작은 수는 계산이 느려져서 들리지 않는 값을 조금 더함
        let (wl, wr) = self.rv.process(s.rv + 1e-15);
        let n = self.buf.len();
        let want = set.time.clamp(1, n - 1);
        if want != self.len {
            self.gate -= 1.0 / 256.0;
            if self.gate <= 0.0 {
                (self.gate, self.len) = (0.0, want);
            }
        } else if self.gate < 1.0 {
            self.gate = (self.gate + 1.0 / 256.0).min(1.0);
        }
        let d = self.buf[(self.i + n - self.len) % n];
        self.lp.0 += (d.0 - self.lp.0) * self.k;
        self.lp.1 += (d.1 - self.lp.1) * self.k;
        let (a, b) = (self.lp.0 * self.gate, self.lp.1 * self.gate);
        self.buf[self.i] = (s.dl + a * set.fb + 1e-15, s.dr + b * set.fb + 1e-15);
        self.i = (self.i + 1) % n;
        (wl * 3.0 + a, wr * 3.0 + b)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn go(set: &FxSet, n: usize) -> Vec<f32> {
        let mut f = Fx::new(48000);
        (0..n).map(|i| f.step(&Sum { rv: if i == 1000 { set.me.0 } else { 0.0 }, dl: if (1000..1100).contains(&i) { set.me.1 } else { 0.0 }, ..Sum::default() }, set).0).collect()
    }
    #[test]
    fn echoes_come_back_on_time_and_fade() {
        let x = go(&FxSet { me: (0.0, 1.0), time: 6000, fb: 0.5, ..FxSet::default() }, 48000);
        let pk = |a: usize| x[a..a + 100].iter().fold(0.0f32, |m, v| m.max(v.abs()));
        assert!(x[..6900].iter().all(|v| v.abs() < 1e-6));
        let (a, b, c) = (pk(7000), pk(13000), pk(19000));
        assert!(a > 0.9 && (b / a - 0.5).abs() < 0.05 && (c / b - 0.5).abs() < 0.05, "{a} {b} {c}");
    }
    #[test]
    fn reverb_rings_and_off_is_silent() {
        let x = go(&FxSet { me: (1.0, 0.0), ..FxSet::default() }, 48000);
        assert!(x[4000..20000].iter().any(|v| v.abs() > 1e-3));
        assert!(go(&FxSet::default(), 5000).iter().all(|v| *v == 0.0));
    }
}
