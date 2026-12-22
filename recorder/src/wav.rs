//! 24비트 WAV 쓰고 읽기. 녹음하면서 바로 디스크에 적어서, 긴 녹음도 메모리를 쓰지 않아요.
use std::fs::File;
use std::io::{BufWriter, Read, Result, Seek, SeekFrom, Write};
use std::path::Path;

pub struct Writer {
    f: BufWriter<File>,
    ch: u16,
    sr: u32,
    pub frames: u64,
    patched: u64,
}

fn header(ch: u16, sr: u32, frames: u64) -> [u8; 44] {
    let data = (frames * ch as u64 * 3).min(u32::MAX as u64 - 36) as u32;
    let mut h = [0u8; 44];
    h[..4].copy_from_slice(b"RIFF");
    h[4..8].copy_from_slice(&(data + 36).to_le_bytes());
    h[8..16].copy_from_slice(b"WAVEfmt ");
    h[16..20].copy_from_slice(&16u32.to_le_bytes());
    h[20..22].copy_from_slice(&1u16.to_le_bytes());
    h[22..24].copy_from_slice(&ch.to_le_bytes());
    h[24..28].copy_from_slice(&sr.to_le_bytes());
    h[28..32].copy_from_slice(&(sr * ch as u32 * 3).to_le_bytes());
    h[32..34].copy_from_slice(&(ch * 3).to_le_bytes());
    h[34..36].copy_from_slice(&24u16.to_le_bytes());
    h[36..40].copy_from_slice(b"data");
    h[40..44].copy_from_slice(&data.to_le_bytes());
    h
}

impl Writer {
    pub fn create(p: &Path, ch: u16, sr: u32) -> Result<Self> {
        let mut f = BufWriter::with_capacity(1 << 16, File::create(p)?);
        f.write_all(&header(ch, sr, 0))?;
        Ok(Writer { f, ch, sr, frames: 0, patched: 0 })
    }
    /// 번갈아 놓인 표본 (채널 수의 배수)
    pub fn write(&mut self, x: &[f32]) -> Result<()> {
        for v in x {
            let i = (v.clamp(-1.0, 1.0) as f64 * 8388607.0).round() as i32;
            self.f.write_all(&i.to_le_bytes()[..3])?;
        }
        self.frames += (x.len() / self.ch as usize) as u64;
        // 5초마다 길이를 적어 둬서, 프로그램이 꺼져도 그때까지 녹음한 것을 열 수 있게 함
        if self.frames - self.patched > self.sr as u64 * 5 {
            self.patch()?;
        }
        Ok(())
    }
    fn patch(&mut self) -> Result<()> {
        self.patched = self.frames;
        self.f.seek(SeekFrom::Start(0))?;
        self.f.write_all(&header(self.ch, self.sr, self.frames))?;
        self.f.seek(SeekFrom::End(0))?;
        Ok(())
    }
    pub fn finish(mut self) -> Result<u64> {
        self.patch()?;
        self.f.flush()?;
        Ok(self.frames)
    }
}

/// 이 프로그램이 쓴 WAV 를 읽음 → (채널 수, 표본)
pub fn read(p: &Path) -> Result<(u16, Vec<f32>)> {
    let mut b = vec![];
    File::open(p)?.read_to_end(&mut b)?;
    if b.len() < 44 || &b[..4] != b"RIFF" || b[34] != 24 {
        return Err(std::io::ErrorKind::InvalidData.into());
    }
    let ch = u16::from_le_bytes([b[22], b[23]]).max(1);
    Ok((ch, b[44..].chunks_exact(3).map(|c| (i32::from_le_bytes([0, c[0], c[1], c[2]]) >> 8) as f32 / 8388607.0).collect()))
}
