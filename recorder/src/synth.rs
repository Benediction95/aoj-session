//! 미디 음표 다루기와 미디 파일 쓰기.
use serde::{Deserialize, Serialize};

/// 타임라인 초와 미디 메시지
pub type Ev = (f64, [u8; 3]);

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Debug)]
pub struct Note {
    pub on: f64,
    pub off: f64,
    pub n: u8,
    pub v: u8,
}

/// 메시지들을 음표와 나머지(페달 등)로 나눔. 안 떼고 끝난 음은 end 에서 뗀 것으로 침
pub fn notes(ev: &[Ev], end: f64) -> (Vec<Note>, Vec<Ev>) {
    let mut open: Vec<Note> = vec![];
    let (mut out, mut rest) = (vec![], vec![]);
    for (t, m) in ev {
        match m[0] & 0xf0 {
            0x90 | 0x80 => {
                if let Some(i) = open.iter().position(|n| n.n == m[1]) {
                    let mut n = open.remove(i);
                    n.off = t.max(n.on + 0.005);
                    out.push(n);
                }
                if m[0] & 0xf0 == 0x90 && m[2] > 0 {
                    open.push(Note { on: *t, off: end, n: m[1], v: m[2] });
                }
            }
            0xb0 | 0xd0 | 0xe0 => rest.push((*t, *m)),
            _ => {}
        }
    }
    out.extend(open.into_iter().map(|mut n| {
        n.off = end.max(n.on + 0.005);
        n
    }));
    out.sort_by(|a, b| a.on.total_cmp(&b.on));
    (out, rest)
}

/// 다시 시간 순서의 메시지로
pub fn events(ns: &[Note], rest: &[Ev]) -> Vec<Ev> {
    let mut v: Vec<Ev> = rest.to_vec();
    for n in ns {
        v.push((n.on, [0x90, n.n, n.v]));
        v.push((n.off, [0x80, n.n, 0]));
    }
    // 같은 시각이면 떼는 것이 먼저
    v.sort_by(|a, b| a.0.total_cmp(&b.0).then((a.1[0] & 0x10).cmp(&(b.1[0] & 0x10))));
    v
}

/// 화면에 그릴 크기 (sec 초마다 하나). 음을 친 세기에서 천천히 작아지는 모양
pub fn shape(ns: &[Note], t0: f64, end: f64, sec: f64) -> Vec<f32> {
    let mut out = vec![0.0f32; ((end - t0) / sec).max(0.0).ceil() as usize];
    for n in ns {
        let a = ((n.on - t0) / sec).max(0.0) as usize;
        for (k, v) in out.iter_mut().enumerate().skip(a) {
            let t = t0 + k as f64 * sec;
            if t >= n.off {
                break;
            }
            *v = v.max((n.v as f64 / 127.0 * (0.35 + 0.65 * (-(t - n.on).max(0.0) * 1.2).exp())) as f32);
        }
    }
    out.iter_mut().for_each(|v| *v = (*v * 1000.0).round() / 1000.0);
    out
}

/// 표준 미디 파일. 곡 0초 = 파일 처음, 빠르기도 함께 넣음
pub fn smf(name: &str, ev: &[Ev], bpm: f64, bpb: u32) -> Vec<u8> {
    const PPQ: f64 = 960.0;
    let bpm = if bpm > 0.0 { bpm } else { 120.0 };
    let var = |out: &mut Vec<u8>, mut n: u32| {
        let mut b = vec![(n & 0x7f) as u8];
        while { n >>= 7; n > 0 } {
            b.push((n & 0x7f) as u8 | 0x80);
        }
        out.extend(b.iter().rev());
    };
    let mut t = vec![0, 0xff, 0x51, 3];
    t.extend(&((60e6 / bpm).round() as u32).to_be_bytes()[1..]);
    t.extend([0, 0xff, 0x58, 4, bpb.clamp(1, 32) as u8, 2, 24, 8]);
    t.extend([0, 0xff, 0x03]);
    var(&mut t, name.len() as u32);
    t.extend(name.as_bytes());
    let mut last = 0u32;
    for (s, m) in ev.iter().filter(|e| e.0 >= 0.0) {
        let k = ((s * bpm / 60.0 * PPQ).round() as u32).max(last);
        var(&mut t, k - last);
        last = k;
        t.extend(&m[..if m[0] & 0xf0 == 0xd0 || m[0] & 0xf0 == 0xc0 { 2 } else { 3 }]);
    }
    t.extend([0, 0xff, 0x2f, 0]);
    let mut f = b"MThd\0\0\0\x06\0\0\0\x01".to_vec();
    f.extend((PPQ as u16).to_be_bytes());
    f.extend(b"MTrk");
    f.extend((t.len() as u32).to_be_bytes());
    f.extend(t);
    f
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn notes_survive_the_round_trip() {
        let ev = vec![(1.0, [0x90, 60, 100]), (1.2, [0xb0, 64, 127]), (1.5, [0x90, 60, 0]), (1.5, [0x90, 64, 90])];
        let (n, r) = notes(&ev, 3.0);
        assert_eq!(n, vec![Note { on: 1.0, off: 1.5, n: 60, v: 100 }, Note { on: 1.5, off: 3.0, n: 64, v: 90 }]);
        let e = events(&n, &r);
        assert_eq!(e.len(), 5);
        assert_eq!(e[2].1, [0x80, 60, 0]);
    }
    #[test]
    fn midi_file_has_right_ticks() {
        let f = smf("건반", &[(0.5, [0x90, 60, 100]), (1.0, [0x80, 60, 0])], 120.0, 4);
        assert_eq!(&f[..4], b"MThd");
        // 120 BPM 에서 0.5초 = 1박 = 960틱 = 0x87 0x40
        assert!(f.windows(5).any(|w| w == [0x87, 0x40, 0x90, 60, 100]));
        assert!(f.windows(4).any(|w| w == [0x87, 0x40, 0x80, 60]));
        let n = u32::from_be_bytes([f[18], f[19], f[20], f[21]]) as usize;
        assert_eq!(f.len(), 22 + n);
    }
}
