//! 건반 소리: 피아노와 스트링은 진짜 악기를 녹음한 소리, 오르간과 패드는 직접 만든 소리.
//! 콜백 안에서 돌기 때문에 소리 낼 때는 메모리를 새로 잡지 않아요.
use crate::reverb::Reverb;
use std::sync::OnceLock;

pub const PIANO: u8 = 0;
pub const ORGAN: u8 = 1;
pub const PAD: u8 = 2;
pub const STRINGS: u8 = 3;
const VOICES: usize = 96;

struct Zone {
    n: f32, // 이 소리의 실제 음높이
    l: u8,
    s: u8,
    g: f32,
    r: f32,
    lp: Option<(f64, f64)>,
    d: Vec<i16>,
}
struct Bank {
    z: Vec<Zone>,
    lev: Vec<f32>,
}
static BANK: [OnceLock<Bank>; 2] = [OnceLock::new(), OnceLock::new()];
static DATA: [&[u8]; 2] = [include_bytes!("../sounds/piano.bin"), include_bytes!("../sounds/strings.bin")];

fn slot(tone: u8) -> Option<usize> {
    match tone {
        PIANO => Some(0),
        STRINGS => Some(1),
        _ => None,
    }
}
pub fn ready(tone: u8) -> bool {
    slot(tone).is_none_or(|i| BANK[i].get().is_some())
}
/// 소리 꾸러미를 풀어 둠 (따로 도는 일꾼에서)
pub fn load(tone: u8) {
    static BUSY: std::sync::Mutex<[bool; 2]> = std::sync::Mutex::new([false; 2]);
    let Some(i) = slot(tone) else { return };
    if BANK[i].get().is_some() || std::mem::replace(&mut BUSY.lock().unwrap_or_else(|e| e.into_inner())[i], true) {
        return;
    }
    std::thread::spawn(move || {
        if let Some(b) = unpack(DATA[i], i == 1) {
            let _ = BANK[i].set(b);
        }
    });
}
fn unpack(b: &'static [u8], strings: bool) -> Option<Bank> {
    let n = u32::from_le_bytes(b.get(4..8)?.try_into().ok()?) as usize;
    let idx: Vec<serde_json::Value> = serde_json::from_slice(b.get(8..8 + n)?).ok()?;
    let body = &b[8 + n..];
    let one = |v: &serde_json::Value| -> Option<Zone> {
        let f = |k: &str| v[k].as_f64();
        let (o, l) = (f("off")? as usize, f("len")? as usize);
        let mut r = lewton::inside_ogg::OggStreamReader::new(std::io::Cursor::new(body.get(o..o + l)?)).ok()?;
        let mut d = Vec::new();
        while let Ok(Some(p)) = r.read_dec_packet_itl() {
            d.extend_from_slice(&p);
        }
        d.shrink_to_fit();
        let t = f("t")? as f32 / 100.0;
        Some(Zone {
            // 스트링은 떨림 때문에 잰 값이 흔들려서 절반만 바로잡음. 피아노는 조율사가 맞춘 그대로 두고, 많이 높은 맨 위쪽만 절반 내림
            n: f("n")? as f32 + if strings { t * 0.5 } else if f("n")? >= 84.0 { -t * 0.5 } else { 0.0 },
            l: f("l")? as u8,
            s: f("s").unwrap_or(0.0) as u8,
            g: f("g")? as f32 / 32768.0,
            r: f("r")? as f32,
            lp: f("a").zip(f("b")),
            d,
        })
    };
    let k = std::thread::available_parallelism().map_or(2, |n| n.get()).clamp(1, 8);
    let z: Vec<Zone> = std::thread::scope(|s| {
        let h: Vec<_> = idx.chunks(idx.len().div_ceil(k)).map(|c| s.spawn(|| c.iter().filter_map(one).collect::<Vec<_>>())).collect();
        h.into_iter().flat_map(|h| h.join().unwrap_or_default()).collect()
    });
    let top = z.iter().map(|z| z.l).max()?;
    let lev = (0..=top).map(|l| z.iter().find(|z| z.l == l).map_or(1.0, |z| z.r)).collect();
    Some(Bank { z, lev })
}
impl Bank {
    fn near(&self, n: f32, l: u8, s: u8) -> usize {
        let d = |z: &Zone| if z.l == l && z.s == s { (z.n - n).abs() } else { 1e9 };
        (0..self.z.len()).min_by(|a, b| d(&self.z[*a]).total_cmp(&d(&self.z[*b]))).unwrap_or(0)
    }
}

const SIN_N: usize = 2048;
fn sin(p: f32) -> f32 {
    static T: OnceLock<Vec<f32>> = OnceLock::new();
    let t = T.get_or_init(|| (0..=SIN_N).map(|i| (i as f32 / SIN_N as f32 * std::f32::consts::TAU).sin()).collect());
    let x = (p - p.floor()) * SIN_N as f32;
    let i = (x as usize).min(SIN_N - 1);
    t[i] + (t[i + 1] - t[i]) * (x - i as f32)
}
fn soft(x: f32) -> f32 {
    // 0.7 까지는 그대로, 그 위는 부드럽게 눌러서 1 을 넘지 않음
    let a = x.abs();
    if a <= 0.7 { x } else { x.signum() * (0.7 + 0.3 * ((a - 0.7) / 0.3).tanh()) }
}

#[derive(Clone, Copy)]
struct Voice {
    on: bool,
    held: bool,
    cut: bool,
    note: u8,
    vel: f32,
    age: f32,
    env: f32,
    att: f32,
    rel: f32,
    z: usize,
    pos: f64,
    inc: f64,
    g: f32,
    ph: [f32; 9],
    pi: [f32; 9],
    pg: [f32; 9],
    f: [f32; 4],
}
const V0: Voice = Voice { on: false, held: false, cut: false, note: 0, vel: 0.0, age: 0.0, env: 0.0, att: 0.0, rel: 0.0, z: 0, pos: 0.0, inc: 0.0, g: 0.0, ph: [0.0; 9], pi: [0.0; 9], pg: [0.0; 9], f: [0.0; 4] };

/// 짧은 지연선 (코러스와 회전 스피커용)
struct Line {
    b: Vec<f32>,
    i: usize,
}
impl Line {
    fn new(sr: f32) -> Self {
        Line { b: vec![0.0; ((sr * 0.05) as usize).next_power_of_two()], i: 0 }
    }
    fn put(&mut self, x: f32) {
        self.i = (self.i + 1) & (self.b.len() - 1);
        self.b[self.i] = x;
    }
    fn get(&self, d: f32) -> f32 {
        let (k, f, m) = (d as usize, d.fract(), self.b.len() - 1);
        let a = self.b[(self.i + self.b.len() - k) & m];
        a + (self.b[(self.i + self.b.len() - k - 1) & m] - a) * f
    }
}

pub struct Synth {
    v: Vec<Voice>,
    sr: f32,
    tone: u8,
    pedal: bool,
    expr: f32,
    expr_to: f32,
    bend: f32,
    rnd: u32,
    rv: Reverb,
    // 오르간
    click: f32,
    fast: bool,
    spin: [f32; 2],
    hz: [f32; 2],
    vib: f32,
    lo: f32,
    hp: [f32; 2],
    lines: [Line; 3],
    lfo: [f32; 3],
}

impl Synth {
    pub fn new(sr: u32) -> Self {
        let _ = sin(0.0);
        let s = sr as f32;
        let mut rv = Reverb::new(sr);
        rv.set_kind(1);
        Synth { v: vec![V0; VOICES], sr: s, tone: PIANO, pedal: false, expr: 1.0, expr_to: 1.0, bend: 0.0, rnd: 1, rv, click: 0.0, fast: false, spin: [0.0, 0.3], hz: [0.8, 0.7], vib: 0.0, lo: 0.0, hp: [0.0; 2], lines: [Line::new(s), Line::new(s), Line::new(s)], lfo: [0.0, 0.33, 0.66] }
    }
    pub fn set_tone(&mut self, t: u8) {
        if t != self.tone {
            self.cut();
            self.v.iter_mut().for_each(|v| v.on = false);
            self.tone = t;
        }
    }
    pub fn off(&mut self) {
        self.pedal = false;
        self.v.iter_mut().for_each(|v| v.held = false);
    }
    /// 바로 멈춤 (멈추기, 다른 자리로 옮기기)
    pub fn cut(&mut self) {
        self.off();
        (self.expr_to, self.bend) = (1.0, 0.0);
        self.v.iter_mut().for_each(|v| v.cut = true);
    }
    fn rand(&mut self) -> f32 {
        self.rnd = self.rnd.wrapping_mul(1664525).wrapping_add(1013904223);
        (self.rnd >> 8) as f32 / (1u32 << 24) as f32
    }
    fn free(&mut self) -> usize {
        (0..VOICES).find(|i| !self.v[*i].on).unwrap_or_else(|| {
            let w = |v: &Voice| v.env * v.g.max(0.01) + if v.held { 10.0 } else { 0.0 } - v.age * 0.01;
            (0..VOICES).min_by(|a, b| w(&self.v[*a]).total_cmp(&w(&self.v[*b]))).unwrap_or(0)
        })
    }
    pub fn event(&mut self, m: [u8; 3]) {
        match m[0] & 0xf0 {
            0x90 if m[2] > 0 => self.start(m[1], m[2] as f32 / 127.0),
            0x80 | 0x90 => self.v.iter_mut().filter(|v| v.note == m[1]).for_each(|v| v.held = false),
            0xb0 => match m[1] {
                1 => self.fast = m[2] >= 64, // 오르간 회전 스피커 빠르게
                11 => self.expr_to = (m[2] as f32 / 127.0).powi(2).max(0.0),
                64 => self.pedal = m[2] >= 64,
                120..=127 => self.off(),
                _ => {}
            },
            0xe0 => self.bend = ((m[1] as i32 | (m[2] as i32) << 7) - 8192) as f32 / 8192.0 * 2.0,
            _ => {}
        }
    }
    fn start(&mut self, n: u8, vel: f32) {
        let first = !self.v.iter().any(|v| v.on && v.held);
        for v in self.v.iter_mut().filter(|v| v.on && v.note == n) {
            v.held = false;
            v.rel = v.rel.min(0.12);
            v.cut |= self.tone != PIANO;
        }
        let nf = n as f32;
        let base = Voice { on: true, held: true, note: n, vel, ..V0 };
        let hz = 440.0 * 2f32.powf((nf - 69.0) / 12.0);
        match self.tone {
            PIANO => {
                let Some(b) = BANK[0].get() else { return };
                const C: [f32; 5] = [30.0, 45.0, 60.0, 85.0, 108.0];
                let k = vel * 127.0;
                let l = [38.0, 53.0, 73.0, 97.0].iter().filter(|x| k >= **x).count();
                // 층이 바뀌어도 크기가 매끄럽게 이어지게
                let i = C.iter().filter(|x| k >= **x).count().clamp(1, 4) - 1;
                let t = (k - C[i]) / (C[i + 1] - C[i]);
                let want = b.lev[i].ln() + (b.lev[i + 1].ln() - b.lev[i].ln()) * t;
                let z = b.near(nf, l as u8, 0);
                let rel = if n >= 89 { 9.0 } else { 0.10 + (60.0 - nf).max(0.0) * 0.004 };
                let f = self.free();
                self.v[f] = Voice { z, inc: self.step(nf - b.z[z].n), g: b.z[z].g * want.exp() / b.lev[l] * 0.95, att: 1.0, env: 1.0, rel, ..base };
            }
            STRINGS => {
                let Some(b) = BANK[1].get() else { return };
                let sec: &[(u8, f32)] = match n {
                    0..=35 => &[(0, 1.0)],
                    36..=42 => &[(0, 0.8), (1, 0.8)],
                    43..=47 => &[(1, 1.1)],
                    48..=54 => &[(1, 0.9), (2, 0.6)],
                    55..=76 => &[(2, 0.6), (3, 0.9)],
                    77..=88 => &[(3, 1.0), (2, 0.4)],
                    _ => &[(3, 1.0)],
                };
                let w = ((vel - 0.25) / 0.6).clamp(0.0, 1.0) * 1.5708;
                for (s, g) in sec {
                    for (l, c) in [(0u8, w.cos()), (1, w.sin())] {
                        if c < 0.05 {
                            continue;
                        }
                        let z = b.near(nf, l, *s);
                        let f = self.free();
                        self.v[f] = Voice { z, inc: self.step(nf - b.z[z].n), g: b.z[z].g * c * g * (0.45 + 0.75 * vel) * 0.62, att: 1.0 / (0.02 + 0.10 * (1.0 - vel)), rel: 0.22, ..base };
                    }
                }
            }
            ORGAN => {
                const BAR: [(f32, f32); 9] = [(0.5, 8.0), (1.5, 7.0), (1.0, 8.0), (2.0, 6.0), (3.0, 4.0), (4.0, 4.0), (5.0, 2.0), (6.0, 3.0), (8.0, 5.0)];
                let mut v = Voice { att: 260.0, rel: 0.012, g: 0.075, ..base };
                for (i, (m, d)) in BAR.iter().enumerate() {
                    let mut f = hz * m;
                    while f > 5900.0 {
                        f *= 0.5;
                    }
                    v.pi[i] = f / self.sr;
                    v.pg[i] = if *d > 0.0 { 10f32.powf(-(8.0 - d) * 0.15) } else { 0.0 };
                    v.ph[i] = self.rand();
                }
                v.f[0] = if first { 1.0 } else { 0.0 };
                self.click = 1.0;
                let f = self.free();
                self.v[f] = v;
            }
            _ => {
                let mut v = Voice { att: 1.0 / (0.55 - 0.35 * vel), rel: 0.75, g: 0.05 * (0.55 + 0.45 * vel), ..base };
                for i in 0..8 {
                    const DET: [f32; 8] = [-11.0, -6.0, -2.0, 3.0, 7.0, 12.0, 0.0, 0.0];
                    v.pi[i] = hz * 2f32.powf(DET[i] / 1200.0) / self.sr * if i == 6 { 0.5 } else { 1.0 };
                    v.ph[i] = self.rand();
                }
                let f = self.free();
                self.v[f] = v;
            }
        }
    }
    fn step(&self, semi: f32) -> f64 {
        2f64.powf(semi as f64 / 12.0) * 48000.0 / self.sr as f64
    }

    #[inline]
    pub fn next(&mut self) -> (f32, f32) {
        let dt = 1.0 / self.sr;
        self.expr += (self.expr_to - self.expr) * dt * 60.0;
        let (mut l, mut r) = (0.0f32, 0.0f32);
        let bend = if self.bend != 0.0 { 2f32.powf(self.bend / 12.0) } else { 1.0 };
        let bank = slot(self.tone).and_then(|i| BANK[i].get());
        self.lfo[0] = (self.lfo[0] + 0.11 * dt).fract();
        let slow = if self.tone == PAD { sin(self.lfo[0]) } else { 0.0 };
        for v in self.v.iter_mut().filter(|v| v.on) {
            v.age += dt;
            let down = v.held || self.pedal;
            if v.cut {
                v.env -= v.env * dt / 0.012;
            } else if !down {
                v.env -= v.env * dt / v.rel;
            } else if v.env < 1.0 {
                v.env = (v.env + dt * v.att).min(1.0);
            }
            if v.env < 0.0003 && (v.cut || !down) {
                v.on = false;
                continue;
            }
            match self.tone {
                PIANO | STRINGS => {
                    let Some(z) = bank.and_then(|b| b.z.get(v.z)) else { continue };
                    let i = v.pos as usize;
                    if i * 2 + 7 >= z.d.len() {
                        v.on = false;
                        continue;
                    }
                    let t = (v.pos - i as f64) as f32;
                    let at = |k: usize, c: usize| z.d[k * 2 + c] as f32;
                    let h = |c: usize| {
                        let (a, b, d, e) = (at(i.saturating_sub(1), c), at(i, c), at(i + 1, c), at(i + 2, c));
                        b + 0.5 * t * (d - a + t * (2.0 * a - 5.0 * b + 4.0 * d - e + t * (3.0 * (b - d) + e - a)))
                    };
                    let g = v.g * v.env;
                    l += h(0) * g;
                    r += h(1) * g;
                    v.pos += v.inc * bend as f64;
                    if let Some((a, b)) = z.lp {
                        if v.pos >= b {
                            v.pos -= b - a;
                        }
                    }
                }
                ORGAN => {
                    let mut s = 0.0;
                    for k in 0..9 {
                        if v.pg[k] > 0.0 {
                            s += sin(v.ph[k]) * v.pg[k];
                            v.ph[k] = (v.ph[k] + v.pi[k] * bend).fract();
                        }
                    }
                    if v.f[0] > 0.001 {
                        s += sin(v.ph[4]) * v.f[0] * 0.9;
                        v.f[0] -= v.f[0] * dt / 0.22;
                    }
                    l += s * v.env * v.g;
                }
                _ => {
                    let saw = |p: f32, d: f32| {
                        let b = if p < d { let t = p / d; t + t - t * t - 1.0 } else if p > 1.0 - d { let t = (p - 1.0) / d; t * t + t + t + 1.0 } else { 0.0 };
                        2.0 * p - 1.0 - b
                    };
                    let (mut a, mut b) = (0.0, 0.0);
                    for k in 0..6 {
                        let s = saw(v.ph[k], v.pi[k]);
                        if k % 2 == 0 { a += s; b += s * 0.35 } else { b += s; a += s * 0.35 }
                    }
                    let sub = sin(v.ph[6]) * 0.9 + sin(v.ph[7]) * 0.8;
                    for k in 0..8 {
                        v.ph[k] = (v.ph[k] + v.pi[k] * bend).fract();
                    }
                    // 천천히 열리는 필터
                    let open = 1.0 - (-v.age * 1.1).exp();
                    let fc = (v.pi[7] * self.sr * (1.3 + open * (1.6 + 2.4 * v.vel) + slow * 0.5) + 180.0).min(9000.0);
                    let g = (std::f32::consts::PI * fc * dt).min(0.9);
                    let g = g * (1.0 + g * g / 3.0);
                    let d = 1.0 / (1.0 + g * (g + 1.25));
                    let mut run = |x: f32, i: usize| {
                        let (s1, s2) = (v.f[i], v.f[i + 1]);
                        let hp = (x - s2 - (g + 1.25) * s1) * d;
                        let bp = g * hp + s1;
                        let lp = g * bp + s2;
                        v.f[i] = g * hp + bp;
                        v.f[i + 1] = g * bp + lp;
                        lp
                    };
                    let e = v.env * v.env * v.g;
                    l += (run(a, 0) + sub) * e;
                    r += (run(b, 2) + sub) * e;
                }
            }
        }
        let wet = match self.tone {
            PIANO => 0.16,
            ORGAN => {
                (l, r) = self.leslie(l, dt);
                0.14
            }
            PAD => {
                // 세 갈래로 번지는 코러스
                self.lines[0].put(l);
                self.lines[1].put(r);
                self.lfo[1] = (self.lfo[1] + 0.31 * dt).fract();
                self.lfo[2] = (self.lfo[2] + 0.47 * dt).fract();
                let ms = self.sr * 0.001;
                let (a, b) = (sin(self.lfo[1]), sin(self.lfo[2]));
                let cl = self.lines[0].get((9.0 + 3.0 * a) * ms) + self.lines[1].get((14.0 - 3.5 * b) * ms);
                let cr = self.lines[1].get((10.0 - 3.0 * a) * ms) + self.lines[0].get((15.0 + 3.5 * b) * ms);
                (l, r) = (l * 0.75 + cl * 0.45, r * 0.75 + cr * 0.45);
                0.45
            }
            _ => 0.34,
        };
        let (l, r) = (l * self.expr, r * self.expr);
        let (a, b) = self.rv.process((l + r) * 0.5 + 1e-18);
        (soft(l + a * wet * 3.0), soft(r + b * wet * 3.0))
    }
    /// 드라이브를 거쳐 도는 스피커: 높은 소리와 낮은 소리가 다른 속도로 돌아요
    fn leslie(&mut self, x: f32, dt: f32) -> (f32, f32) {
        let mut x = x;
        if self.click > 0.001 {
            x += (self.rand() - 0.5) * self.click * 0.05;
            self.click -= self.click * dt / 0.0022;
        }
        let ms = self.sr * 0.001;
        self.vib = (self.vib + 6.9 * dt).fract();
        self.lines[2].put(x);
        let x = x * 0.72 + self.lines[2].get((0.55 + 0.26 * sin(self.vib)) * ms) * 0.38;
        let x = ((x * 2.1 + 0.08).tanh() - 0.0798) * 0.52;
        self.lo += (x - self.lo) * (std::f32::consts::TAU * 800.0 * dt);
        let hi = x - self.lo;
        let to = if self.fast { [6.7, 5.7] } else { [0.83, 0.67] };
        for (k, tc) in [0.45f32, 1.8].iter().enumerate() {
            self.hz[k] += (to[k] - self.hz[k]) * dt / tc;
            self.spin[k] = (self.spin[k] + self.hz[k] * dt).fract();
        }
        self.lines[0].put(hi);
        self.lines[1].put(self.lo);
        let mic = |s: &Self, off: f32| {
            let (h, d) = (sin(s.spin[0] + off), sin(1.0 - s.spin[1] + off));
            s.lines[0].get((1.2 + 0.45 * h) * ms) * (0.78 + 0.30 * h) * 1.55 + s.lines[1].get((1.2 + 0.18 * d) * ms) * (0.9 + 0.13 * d)
        };
        let (l, r) = (mic(self, 0.0), mic(self, 0.31));
        self.hp[0] += (l - self.hp[0]) * 160.0 * dt;
        self.hp[1] += (r - self.hp[1]) * 160.0 * dt;
        (l - self.hp[0], r - self.hp[1])
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    pub fn wait(t: u8) {
        load(t);
        while !ready(t) {
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
    }
    fn play(t: u8, sr: u32, ev: &[(f32, [u8; 3])], sec: f32) -> Vec<f32> {
        wait(t);
        let mut s = Synth::new(sr);
        s.set_tone(t);
        let (mut i, mut o) = (0, vec![]);
        for f in 0..(sec * sr as f32) as usize {
            while i < ev.len() && ev[i].0 * sr as f32 <= f as f32 {
                s.event(ev[i].1);
                i += 1;
            }
            let (l, r) = s.next();
            o.push(l);
            o.push(r);
        }
        o
    }
    /// 가장 센 배음 자리로 음높이를 어림 (센트)
    fn cents(x: &[f32], sr: f32, hz: f32) -> f32 {
        let m: Vec<f32> = x.chunks(2).map(|c| c[0] + c[1]).collect();
        let e = |c: f32| {
            let (mut a, mut b) = (0.0f64, 0.0f64);
            for (i, v) in m.iter().enumerate() {
                let w = 0.5 - 0.5 * (std::f64::consts::TAU * i as f64 / m.len() as f64).cos();
                let p = std::f64::consts::TAU * i as f64 * (hz * 2f32.powf(c / 1200.0)) as f64 / sr as f64;
                a += *v as f64 * w * p.cos();
                b += *v as f64 * w * p.sin();
            }
            a * a + b * b
        };
        (-30..=30).map(|k| k as f32 * 2.0).max_by(|a, b| e(*a).total_cmp(&e(*b))).unwrap()
    }
    #[test]
    fn every_tone_is_in_tune_and_goes_silent() {
        for t in [PIANO, ORGAN, PAD, STRINGS] {
            for (sr, n) in [(48000, 45u8), (44100, 61), (48000, 74)] {
                let hz = 440.0 * 2f32.powf((n as f32 - 69.0) / 12.0);
                let x = play(t, sr, &[(0.0, [0x90, n, 90]), (3.0, [0x80, n, 0])], 9.0);
                let k = sr as usize * 2;
                let c = cents(&x[k * 3 / 4..k * 3], sr as f32, hz);
                let pk = |a: usize, b: usize| x[a..b].iter().fold(0.0f32, |m, v| m.max(v.abs()));
                println!("tone {t} note {n}: {c} cents, peak {:.3}, tail {:.5}", pk(0, k * 3), pk(k * 8, k * 9));
                assert!(c.abs() <= 14.0, "tone {t} note {n} {c}");
                assert!(pk(0, k * 3) > 0.04 && pk(0, k * 3) < 0.9);
                assert!(pk(k * 8, k * 9) < 0.004);
            }
        }
    }
    #[test]
    fn strings_hold_forever_and_big_chords_do_not_clip() {
        let mut ev: Vec<(f32, [u8; 3])> = [36, 43, 48, 52, 55, 60, 64, 67, 72, 76].iter().map(|n| (0.0, [0x90, *n, 127])).collect();
        ev.insert(0, (0.0, [0xb0, 64, 127]));
        for t in [PIANO, ORGAN, PAD, STRINGS] {
            let x = play(t, 48000, &ev, 20.0);
            assert!(x.iter().all(|v| v.is_finite() && v.abs() <= 1.0));
            let pk = |a: usize| x[a * 96000..(a + 1) * 96000].iter().fold(0.0f32, |m, v| m.max(v.abs()));
            assert!(t == PIANO || pk(18) > pk(4) * 0.4, "{t}");
        }
    }
    /// 듣고 재 볼 견본: cargo test --release demo -- --ignored
    #[test]
    #[ignore]
    fn demo() {
        let song: [(&[u8], f32); 4] = [(&[41, 53, 60, 64, 69, 72], 0.0), (&[43, 55, 59, 62, 67, 74], 2.0), (&[40, 52, 59, 62, 67, 71], 4.0), (&[45, 57, 60, 64, 67, 72], 6.0)];
        for (t, name) in [(PIANO, "piano"), (ORGAN, "organ"), (PAD, "pad"), (STRINGS, "strings")] {
            let mut ev = vec![];
            for (c, s) in song {
                for (i, n) in c.iter().enumerate() {
                    ev.push((s + if t == PIANO { i as f32 * 0.12 } else { 0.0 }, [0x90, *n, 62 + i as u8 * 7]));
                    ev.push((s + 1.92, [0x80, *n, 0]));
                }
            }
            if t == ORGAN {
                ev.push((4.0, [0xb0, 1, 127]));
            }
            ev.sort_by(|a, b| a.0.total_cmp(&b.0));
            let t0 = std::time::Instant::now();
            let x = play(t, 48000, &ev, 11.0);
            println!("{name}: {:.1}% of real time", t0.elapsed().as_secs_f32() / 11.0 * 100.0);
            let mut w = crate::wav::Writer::create(std::path::Path::new(&format!("/tmp/snd/{name}.wav")), 2, 48000).unwrap();
            w.write(&x).unwrap();
            w.finish().unwrap();
        }
    }
}
