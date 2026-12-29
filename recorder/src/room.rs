//! 레코딩 룸: 트랙마다 따로 녹음한 테이크를 폴더에 모으고, 켜 둔 테이크를 겹쳐서 하나로 만들어요.
use crate::{synth, wav};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

pub const MAX_CH: usize = 32;

#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
pub struct Track {
    pub name: String,
    /// 인터페이스 입력 번호 (0부터). 하나면 모노, 둘이면 스테레오
    pub ch: Vec<u8>,
    /// 미디로 받는 건반 (소리 채널 없이 .mid 로 저장)
    #[serde(default)]
    pub midi: bool,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct RTake {
    pub id: u64,
    /// 쓰는 구간 (타임라인 초)
    pub a: f64,
    pub b: f64,
    /// 파일 첫 표본의 타임라인 위치
    pub t0: f64,
    pub sr: u32,
    pub on: bool,
    pub punch: bool,
    pub names: Vec<String>,
    pub peaks: Vec<f32>,
    #[serde(default)]
    pub midi: Vec<synth::Ev>,
    #[serde(default)]
    pub midi_name: String,
}

#[derive(Serialize, Deserialize, Default)]
struct Saved {
    takes: Vec<RTake>,
}

struct Live {
    id: u64,
    files: Vec<(wav::Writer, usize, usize)>, // 파일, 첫 채널, 채널 수
    mix: wav::Writer,
    n: usize,
    peak: f32,
    count: u32,
    peaks: Vec<f32>,
    tmp: Vec<f32>,
}

pub struct Room {
    pub title: String,
    pub dir: PathBuf,
    pub tracks: Vec<Track>,
    pub takes: Vec<RTake>,
    live: Option<Live>,
}

/// 파일 이름에 못 쓰는 글자를 뺌
pub fn clean(s: &str, or: &str) -> String {
    let t: String = s.chars().map(|c| if c.is_control() || r#"<>:"/\|?*"#.contains(c) { ' ' } else { c }).take(60).collect();
    let t = t.trim().trim_end_matches('.').trim().to_string();
    if t.is_empty() { or.into() } else { t }
}

/// 소리 막대 하나의 길이 (초)
pub const PEAK_SEC: f64 = 0.05;

impl Room {
    pub fn open(base: &Path, title: &str, tracks: Vec<Track>) -> std::io::Result<Room> {
        let dir = base.join(clean(title, "레코딩 룸"));
        std::fs::create_dir_all(&dir)?;
        let s: Saved = std::fs::read(dir.join("room.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        let takes = s.takes.into_iter().filter(|t| Self::take_dir(&dir, t.id).join("mix.wav").exists()).collect();
        Ok(Room { title: title.into(), dir, tracks, takes, live: None })
    }
    fn take_dir(dir: &Path, id: u64) -> PathBuf {
        dir.join(format!("테이크 {id:02}"))
    }
    pub fn save(&self) {
        let _ = std::fs::write(self.dir.join("room.json"), serde_json::to_vec(&Saved { takes: self.takes.clone() }).unwrap_or_default());
    }
    pub fn channels(&self) -> usize {
        self.tracks.iter().map(|t| t.ch.len()).sum::<usize>().max(1) // 미디만 있어도 길이를 재려고 한 칸은 받음
    }
    pub fn midi_name(&self) -> Option<&str> {
        self.tracks.iter().find(|t| t.midi).map(|t| t.name.as_str())
    }
    fn audio(&self) -> impl Iterator<Item = &Track> {
        self.tracks.iter().filter(|t| !t.ch.is_empty())
    }
    fn file(i: usize, name: &str) -> String {
        format!("{:02} {}.wav", i + 1, clean(name, "트랙"))
    }

    pub fn begin(&mut self, sr: u32) -> std::io::Result<u64> {
        // 지운 테이크의 번호를 다시 쓰면 옛 파일을 덮어쓸 수 있어서, 폴더가 없는 번호를 씀
        let mut id = self.takes.iter().map(|t| t.id).max().unwrap_or(0) + 1;
        while Self::take_dir(&self.dir, id).exists() {
            id += 1;
        }
        let d = Self::take_dir(&self.dir, id);
        std::fs::create_dir_all(&d)?;
        let (mut files, mut at) = (vec![], 0);
        for (i, t) in self.audio().enumerate() {
            files.push((wav::Writer::create(&d.join(Self::file(i, &t.name)), t.ch.len() as u16, sr)?, at, t.ch.len()));
            at += t.ch.len();
        }
        let mix = wav::Writer::create(&d.join("mix.wav"), 2, sr)?;
        self.live = Some(Live { id, files, mix, n: at.max(1), peak: 0.0, count: 0, peaks: vec![], tmp: vec![] });
        Ok(id)
    }

    /// 녹음 표본 (채널이 번갈아 놓임)
    pub fn write(&mut self, x: &[f32], sr: u32) -> std::io::Result<()> {
        let Some(l) = self.live.as_mut() else { return Ok(()) };
        let n = l.n.max(1);
        for (w, at, k) in l.files.iter_mut() {
            l.tmp.clear();
            for f in x.chunks_exact(n) {
                l.tmp.extend_from_slice(&f[*at..*at + *k]);
            }
            w.write(&l.tmp)?;
        }
        l.tmp.clear();
        let win = (sr as f64 * PEAK_SEC) as u32;
        let g = mix_gain(l.files.len());
        for f in x.chunks_exact(n) {
            let (mut a, mut b) = (0.0, 0.0);
            for (_, at, k) in &l.files {
                a += f[*at];
                b += f[*at + *k - 1];
            }
            let (a, b) = (a * g, b * g);
            l.tmp.push(a);
            l.tmp.push(b);
            l.peak = l.peak.max(a.abs()).max(b.abs());
            l.count += 1;
            if l.count >= win {
                l.peaks.push((l.peak * 1000.0).round() / 1000.0);
                (l.peak, l.count) = (0.0, 0);
            }
        }
        l.mix.write(&l.tmp)
    }

    pub fn cancel(&mut self) {
        if let Some(l) = self.live.take() {
            let d = Self::take_dir(&self.dir, l.id);
            drop(l);
            let _ = std::fs::remove_dir_all(d);
        }
    }

    /// 녹음 끝. b 는 실제 길이를 넘지 않게 맞춤
    pub fn end(&mut self, a: f64, b: f64, punch: bool, t0: f64, sr: u32, midi: Vec<synth::Ev>) -> std::io::Result<Option<RTake>> {
        let Some(l) = self.live.take() else { return Ok(None) };
        let id = l.id;
        for (w, _, _) in l.files {
            w.finish()?;
        }
        let frames = l.mix.finish()?;
        let b = b.min(t0 + frames as f64 / sr as f64);
        if b - a < 0.2 {
            let _ = std::fs::remove_dir_all(Self::take_dir(&self.dir, id));
            return Ok(None);
        }
        let names: Vec<String> = self.audio().map(|t| t.name.clone()).collect();
        let mut peaks = l.peaks;
        if names.is_empty() {
            // 미디만 녹음했으면 소리 대신 음표로 그림 (들을 때는 건반 소리로 바로 연주)
            let _ = std::fs::remove_file(Self::take_dir(&self.dir, id).join("mix.wav"));
            peaks = synth::shape(&synth::notes(&midi, b).0, t0, b, PEAK_SEC);
        }
        let t = RTake { id, a, b, t0, sr, on: true, punch, names, peaks, midi, midi_name: self.midi_name().unwrap_or("").into() };
        self.takes.push(t.clone());
        self.save();
        Ok(Some(t))
    }

    pub fn delete(&mut self, id: u64) {
        if self.takes.iter().any(|t| t.id == id) {
            self.takes.retain(|t| t.id != id);
            let _ = std::fs::remove_dir_all(Self::take_dir(&self.dir, id));
            self.save();
        }
    }

    /// 테이크의 양 끝을 당김. 시작 전 한 마디부터 녹음되어 있어서, 왼쪽을 당기면 숨어 있던 앞부분이 나와요
    pub fn trim(&mut self, id: u64, a: f64, b: f64) -> bool {
        let Some(t) = self.takes.iter_mut().find(|t| t.id == id) else { return false };
        let end = (t.t0 + t.peaks.len() as f64 * PEAK_SEC).max(t.b);
        let (a, b) = (a.max(t.t0).max(0.0), b.min(end));
        if !(b - a >= 0.05) {
            return false;
        }
        (t.a, t.b) = (a, b);
        self.save();
        true
    }

    /// 켜 둔 테이크를 순서대로 겹침 (나중 것이 위). 이음새는 10ms 로 부드럽게 넘김
    fn stack(&self, sr: u32, ch: usize, pick: impl Fn(&RTake) -> Option<PathBuf>) -> Vec<f32> {
        let mut out: Vec<f32> = vec![];
        for t in self.takes.iter().filter(|t| t.on && t.sr == sr) {
            let Some(p) = pick(t) else { continue };
            let Ok((c, x)) = wav::read(&p) else { continue };
            let (c, s) = (c as usize, sr as f64);
            let (fa, fb, t0) = ((t.a * s) as i64, (t.b * s) as i64, (t.t0 * s).round() as i64);
            let need = fb.max(0) as usize * ch;
            if out.len() < need {
                out.resize(need, 0.0);
            }
            let fade = (s * 0.01) as i64;
            for f in fa.max(0)..fb {
                let w = (((f - fa + 1).min(fb - f)) as f32 / fade as f32).min(1.0);
                let j = f - t0;
                for k in 0..ch {
                    let v = if j >= 0 { x.get(j as usize * c + k.min(c - 1)).copied().unwrap_or(0.0) } else { 0.0 };
                    let o = &mut out[f as usize * ch + k];
                    *o = *o * (1.0 - w) + v * w;
                }
            }
        }
        out
    }
    /// 켜 둔 테이크의 음표를 겹침: 나중 테이크의 구간에 있던 앞 음표는 빼고, 걸친 음은 잘라요
    pub fn comp_midi(&self) -> Vec<synth::Ev> {
        let (mut ns, mut rest): (Vec<synth::Note>, Vec<synth::Ev>) = (vec![], vec![]);
        for t in self.takes.iter().filter(|t| t.on && !t.midi_name.is_empty()) {
            ns.retain(|n| n.on < t.a || n.on >= t.b);
            ns.iter_mut().filter(|n| n.on < t.a && n.off > t.a).for_each(|n| n.off = t.a);
            rest.retain(|e| e.0 < t.a || e.0 >= t.b);
            let (n, r) = synth::notes(&t.midi, t.b);
            // 박자보다 살짝 먼저 친 첫 음도 살림
            ns.extend(n.into_iter().filter(|n| n.on >= t.a - 0.08 && n.on < t.b).map(|mut n| {
                n.off = n.off.min(t.b + 0.5);
                n
            }));
            rest.extend(r.into_iter().filter(|e| e.0 >= t.a - 0.08 && e.0 < t.b));
            if t.b > t.a {
                rest.push((t.b, [0xb0, 64, 0])); // 밟힌 채 끝난 페달을 뗌
            }
        }
        synth::events(&ns, &rest)
    }
    pub fn comp_mix(&self, sr: u32) -> Vec<f32> {
        self.stack(sr, 2, |t| (!t.names.is_empty()).then(|| Self::take_dir(&self.dir, t.id).join("mix.wav")))
    }

    /// 켜 둔 테이크를 트랙마다 한 파일로. 모두 곡 0초부터 시작해서 다른 프로그램에 그대로 올리면 맞음
    pub fn export(&self, sr: u32, bpm: f64, bpb: u32) -> std::io::Result<Vec<PathBuf>> {
        let d = self.dir.join("완성 트랙");
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d)?;
        let mut names: Vec<(String, u16)> = vec![];
        for t in self.takes.iter().filter(|t| t.on && t.sr == sr) {
            for (i, n) in t.names.iter().enumerate() {
                if !names.iter().any(|x| &x.0 == n) {
                    let ch = wav::read(&Self::take_dir(&self.dir, t.id).join(Self::file(i, n))).map(|x| x.0).unwrap_or(1);
                    names.push((n.clone(), ch));
                }
            }
        }
        let mut out = vec![];
        for (i, (n, ch)) in names.iter().enumerate() {
            let x = self.stack(sr, *ch as usize, |t| {
                t.names.iter().position(|m| m == n).map(|j| Self::take_dir(&self.dir, t.id).join(Self::file(j, n)))
            });
            let p = d.join(Self::file(i, n));
            let mut w = wav::Writer::create(&p, *ch, sr)?;
            w.write(&x)?;
            w.finish()?;
            out.push(p);
        }
        if let Some(t) = self.takes.iter().rev().find(|t| t.on && !t.midi_name.is_empty()) {
            let p = d.join(format!("{:02} {}.mid", names.len() + 1, clean(&t.midi_name, "건반")));
            std::fs::write(&p, synth::smf(&t.midi_name, &self.comp_midi(), bpm, bpb))?;
            out.push(p);
        }
        Ok(out)
    }
}

/// 트랙이 많으면 섞은 소리가 넘치지 않게 줄임
pub fn mix_gain(tracks: usize) -> f32 {
    if tracks <= 2 { 1.0 } else { 1.0 / (tracks as f32 / 2.0).sqrt() }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn tmp(n: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("aoj-room-{n}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        d
    }
    fn rec(r: &mut Room, v: [f32; 3], a: f64, b: f64, punch: bool, t0: f64) -> RTake {
        r.begin(48000).unwrap();
        let x: Vec<f32> = (0..48000 * 3).flat_map(|_| v).collect();
        for c in x.chunks(3 * 700) {
            r.write(c, 48000).unwrap();
        }
        r.end(a, b, punch, t0, 48000, vec![]).unwrap().unwrap()
    }
    #[test]
    fn tracks_are_separate_and_punch_replaces_only_its_region() {
        let base = tmp("a");
        let tr = vec![Track { name: "Kick".into(), ch: vec![0], midi: false }, Track { name: "OH".into(), ch: vec![4, 5], midi: false }];
        let mut r = Room::open(&base, "곡: 1/2", tr.clone()).unwrap();
        assert!(r.dir.ends_with("곡  1 2"));
        rec(&mut r, [0.1, 0.2, 0.3], 0.0, 2.5, false, -0.5);
        rec(&mut r, [0.5, 0.6, 0.7], 1.0, 2.0, true, 0.0);
        let f = r.export(48000, 120.0, 4).unwrap();
        assert_eq!(f.len(), 2);
        let (c, k) = wav::read(&f[0]).unwrap();
        assert_eq!((c, k.len()), (1, 120000));
        assert!((k[24000] - 0.1).abs() < 1e-3 && (k[72000] - 0.5).abs() < 1e-3 && (k[110000] - 0.1).abs() < 1e-3);
        let (c, o) = wav::read(&f[1]).unwrap();
        assert_eq!(c, 2);
        assert!((o[72000 * 2] - 0.6).abs() < 1e-3 && (o[72000 * 2 + 1] - 0.7).abs() < 1e-3);
        // 끈 테이크는 빠지고, 다시 들어와도 그대로 있음
        r.takes[1].on = false;
        r.save();
        let r = Room::open(&base, "곡: 1/2", tr).unwrap();
        assert_eq!(r.takes.len(), 2);
        assert!((r.comp_mix(48000)[72000 * 2] - 0.3).abs() < 1e-3);
        let _ = std::fs::remove_dir_all(base);
    }
    #[test]
    fn pulling_the_left_edge_brings_out_the_bar_before() {
        let base = tmp("trim");
        let mut r = Room::open(&base, "", vec![Track { name: "Vo".into(), ch: vec![0], midi: false }]).unwrap();
        r.begin(48000).unwrap();
        r.write(&[vec![0.2; 48000], vec![0.4; 96000]].concat(), 48000).unwrap(); // 앞 1초는 프리롤
        let t = r.end(3.0, 4.5, false, 2.0, 48000, vec![]).unwrap().unwrap();
        let at = |r: &Room, s: f64| r.comp_mix(48000).get((s * 48000.0) as usize * 2).copied().unwrap_or(0.0);
        assert!(at(&r, 2.5) == 0.0 && (at(&r, 3.5) - 0.4).abs() < 1e-3);
        assert!(r.trim(t.id, 0.0, 99.0));
        assert!((r.takes[0].a - 2.0).abs() < 1e-9 && (r.takes[0].b - 5.0).abs() < 1e-6); // 녹음된 데까지만
        assert!((at(&r, 2.5) - 0.2).abs() < 1e-3 && (at(&r, 4.8) - 0.4).abs() < 1e-3);
        assert!(!r.trim(t.id, 4.0, 4.0) && !r.trim(99, 2.0, 3.0));
        assert!(r.trim(t.id, 2.8, 4.0));
        assert!((Room::open(&base, "", vec![]).unwrap().takes[0].a - 2.8).abs() < 1e-9);
        let _ = std::fs::remove_dir_all(base);
    }
    #[test]
    fn deleting_never_reuses_a_folder_and_short_takes_vanish() {
        let base = tmp("b");
        let mut r = Room::open(&base, "", vec![Track { name: "Vo".into(), ch: vec![0], midi: false }]).unwrap();
        r.begin(48000).unwrap();
        r.write(&[0.1; 100], 48000).unwrap();
        assert!(r.end(0.0, 1.0, false, 0.0, 48000, vec![]).unwrap().is_none());
        assert!(r.takes.is_empty());
        let _ = std::fs::remove_dir_all(base);
    }

    #[test]
    fn keys_come_out_as_a_midi_file() {
        let base = tmp("c");
        let mut r = Room::open(&base, "k", vec![Track { name: "건반".into(), ch: vec![], midi: true }]).unwrap();
        assert_eq!(r.channels(), 1);
        for (a, b, p, ev) in [
            (0.0, 3.0, false, vec![(0.5, [0x90, 60, 90]), (1.8, [0x80, 60, 0]), (2.5, [0x90, 62, 90]), (2.7, [0x80, 62, 0])]),
            (1.0, 2.0, true, vec![(0.7, [0x90, 70, 90]), (0.8, [0x80, 70, 0]), (1.2, [0x90, 64, 90]), (1.4, [0x80, 64, 0])]),
        ] {
            r.begin(48000).unwrap();
            r.write(&vec![0.0; 48000 * 3], 48000).unwrap();
            let t = r.end(a, b, p, 0.0, 48000, ev).unwrap().unwrap();
            assert!(t.peaks.iter().any(|v| *v > 0.02));
        }
        let (n, _) = synth::notes(&r.comp_midi(), 9.0);
        assert_eq!(n.iter().map(|x| x.n).collect::<Vec<_>>(), [60, 64, 62]);
        assert!((n[0].off - 1.0).abs() < 1e-9);
        let f = r.export(48000, 100.0, 4).unwrap();
        assert_eq!(f.len(), 1);
        assert!(f[0].to_string_lossy().ends_with("01 건반.mid"));
        let _ = std::fs::remove_dir_all(base);
    }
}
