//! 내 컴퓨터 안(127.0.0.1)에서만 열리는 웹소켓. 허락된 주소의 페이지만 연결할 수 있어요.
use crate::hub::{Cmd, Hub, Out};
use crate::rt::{Guide, Stem, STEMS};
use crossbeam_channel::{unbounded, Sender};
use serde_json::{json, Value};
use std::io::ErrorKind;
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tungstenite::handshake::server::{ErrorResponse, Request, Response};
use tungstenite::{accept_hdr, Error, Message, WebSocket};

pub const PORT: u16 = 47800;
/// 이 주소의 스튜디오만 연결할 수 있어요
const ORIGINS: [&str; 3] = ["https://aojmusic.com", "https://www.aojmusic.com", "https://benediction95.github.io"];
/// 가이드 최대 길이: 30분 (48kHz 스테레오)
const MAX_FRAMES: u64 = 48000 * 60 * 30 * 2;

/// 웹소켓으로 오는 덩어리의 첫 4바이트
pub const TAG_GUIDE: u8 = 1;
pub const TAG_TALK: u8 = 2;
pub const TAG_AUDIO: u8 = 3;
pub const TAG_VIDEO: u8 = 4;
pub const TAG_UI_VIDEO: u8 = 5;
pub const TAG_AIR: u8 = 6;
pub const TAG_FILE: u8 = 7;
pub const TAG_STEM: u8 = 8;
/// 멀티트랙을 모두 합친 최대 표본 수 (16비트라서 약 1.2GB)
const MAX_STEM: usize = 600_000_000;

pub fn origin_ok(origin: Option<&str>, dev: bool) -> bool {
    match origin {
        Some(o) if ORIGINS.contains(&o) => true,
        Some(o) => dev && o.starts_with("http://localhost:"),
        None => false,
    }
}

pub fn spawn(hub: Arc<Hub>, tx: Sender<Cmd>, dev: bool) -> std::io::Result<()> {
    let l = TcpListener::bind(("127.0.0.1", PORT))?;
    static ID: AtomicU64 = AtomicU64::new(1);
    std::thread::spawn(move || {
        for s in l.incoming().flatten() {
            let (hub, tx) = (hub.clone(), tx.clone());
            let id = ID.fetch_add(1, Ordering::Relaxed);
            std::thread::spawn(move || {
                let _ = client(s, id, &hub, &tx, dev);
                if hub.drop_studio(id) {
                    let _ = tx.send(Cmd::StudioGone);
                }
            });
        }
    });
    Ok(())
}

fn client(s: TcpStream, id: u64, hub: &Arc<Hub>, tx: &Sender<Cmd>, dev: bool) -> Option<()> {
    s.set_nodelay(true).ok()?;
    s.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
    #[allow(clippy::result_large_err)]
    let check = |req: &Request, res: Response| -> Result<Response, ErrorResponse> {
        let o = req.headers().get("origin").and_then(|v| v.to_str().ok());
        if origin_ok(o, dev) {
            Ok(res)
        } else {
            let mut e = ErrorResponse::new(Some("origin not allowed".into()));
            *e.status_mut() = tungstenite::http::StatusCode::FORBIDDEN;
            Err(e)
        }
    };
    let mut ws = accept_hdr(s, check).ok()?;
    ws.get_mut().set_read_timeout(Some(Duration::from_millis(8))).ok()?;
    ws.get_mut().set_write_timeout(Some(Duration::from_secs(20))).ok()?;
    let (otx, orx) = unbounded::<Out>();
    let mut guide: Option<(Vec<f32>, Vec<f32>, u64, Value)> = None;
    let mut stems: Vec<Stem> = vec![];
    loop {
        match ws.read() {
            Ok(Message::Text(t)) => {
                let v: Value = serde_json::from_str(&t).unwrap_or(Value::Null);
                match v["t"].as_str().unwrap_or("") {
                    "hello" => {
                        if dev && v["role"] == "ui" {
                            let o = otx.clone();
                            hub.set_ui(Box::new(move |s| {
                                let _ = o.send(Out::Text(s));
                            }));
                            let _ = tx.send(Cmd::Json(json!({"t":"state"})));
                        } else {
                            hub.set_studio(id, otx.clone());
                            if v["role"] != "room" {
                                let _ = tx.send(Cmd::Json(json!({"t":"room_close"})));
                            }
                            let _ = tx.send(Cmd::StudioHello);
                        }
                    }
                    "guide_begin" => {
                        let n = v["frames"].as_u64().unwrap_or(0);
                        guide = (n > 0 && n <= MAX_FRAMES).then(|| (Vec::with_capacity(n as usize * 2), vec![], n, v));
                        // 멀티트랙: ch 가 없으면 프로그램이 이미 가진 것(id)을 그대로 씀
                        stems = guide.iter().flat_map(|g| g.3["stems"].as_array().into_iter().flatten()).take(STEMS).map(|s| Stem { id: s["id"].as_u64().unwrap_or(0) as u32, ch: s["ch"].as_u64().unwrap_or(0).min(2) as usize, d: vec![] }).collect();
                    }
                    "guide_end" => {
                        if let Some((mut d, me, n, m)) = guide.take() {
                            if stems.is_empty() {
                                d.resize(n as usize * 2, 0.0);
                            }
                            let g = Guide {
                                data: Arc::new(d),
                                me: Arc::new(me),
                                me_ch: 1,
                                stems: Arc::new(std::mem::take(&mut stems).into_iter().map(Arc::new).collect()),
                                midi: Arc::default(),
                                frames: n,
                                bpm: m["bpm"].as_f64().unwrap_or(120.0).clamp(20.0, 400.0),
                                first: m["first"].as_f64().unwrap_or(0.0),
                                bpb: m["bpb"].as_u64().unwrap_or(4).clamp(1, 12) as u32,
                            };
                            let _ = tx.send(Cmd::Guide(g, m["title"].as_str().unwrap_or("").chars().take(80).collect()));
                        }
                    }
                    _ => {
                        let _ = tx.send(Cmd::Json(v));
                    }
                }
            }
            Ok(Message::Binary(b)) if b.len() > 4 => match b[0] {
                TAG_GUIDE => {
                    if let Some((d, me, n, _)) = guide.as_mut() {
                        // 둘째 바이트: 0 = 가이드(스테레오), 1 = 전에 녹음한 내 악기(모노)
                        let (d, w) = if b[1] == 1 { (me, 1) } else { (d, 2) };
                        let room = (*n as usize * w).saturating_sub(d.len());
                        d.extend(b[4..].chunks_exact(4).take(room).map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]])));
                    }
                }
                TAG_STEM => {
                    let used: usize = stems.iter().map(|s| s.d.len()).sum();
                    if let (Some((_, _, n, _)), Some(s)) = (guide.as_ref(), stems.get_mut(b[1] as usize)) {
                        let room = (*n as usize * s.ch).saturating_sub(s.d.len()).min(MAX_STEM.saturating_sub(used));
                        s.d.extend(b[4..].chunks_exact(2).take(room).map(|c| i16::from_le_bytes([c[0], c[1]])));
                    }
                }
                TAG_TALK if b.len() < 1 << 18 => {
                    let _ = tx.send(Cmd::Talk(b[4..].chunks_exact(4).map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect()));
                }
                TAG_UI_VIDEO if dev => {
                    if let Some(c) = parse_video(&b[4..]) {
                        let _ = tx.send(c);
                    }
                }
                _ => {}
            },
            Ok(Message::Close(_)) => return None,
            Ok(_) => {}
            Err(Error::Io(e)) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) => {}
            Err(_) => return None,
        }
        flush_out(&mut ws, &orx)?;
    }
}

fn flush_out(ws: &mut WebSocket<TcpStream>, orx: &crossbeam_channel::Receiver<Out>) -> Option<()> {
    while let Ok(o) = orx.try_recv() {
        ws.send(match o {
            Out::Text(s) => Message::text(s),
            Out::Bin(b) => Message::binary(b),
            Out::Pcm { d, ch, from, to } => {
                let mut m = Vec::with_capacity(4 + (to - from) * 4);
                m.extend([TAG_AUDIO, ch as u8, 0, 0]);
                m.extend(d[ch][from..to].iter().flat_map(|x| x.to_le_bytes()));
                Message::binary(m)
            }
        })
        .ok()?;
    }
    Some(())
}

/// 영상 덩어리: [머리말 길이 u32][머리말 JSON][영상]
pub fn parse_video(b: &[u8]) -> Option<Cmd> {
    let n = u32::from_le_bytes(b.get(..4)?.try_into().ok()?) as usize;
    let h: Value = serde_json::from_slice(b.get(4..4usize.checked_add(n)?)?).ok()?;
    Some(Cmd::Video {
        take: h["take"].as_u64()?,
        mime: h["mime"].as_str().unwrap_or("video/webm").to_string(),
        vt0: h["vt0"].as_f64().unwrap_or(0.0),
        data: b[4 + n..].to_vec(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_our_site_may_connect() {
        for o in ORIGINS {
            assert!(origin_ok(Some(o), false));
        }
        assert!(!origin_ok(Some("http://aojmusic.com"), false));
        assert!(!origin_ok(Some("https://evil.example"), true));
        assert!(!origin_ok(Some("https://benediction95.github.io.evil.example"), true));
        assert!(!origin_ok(Some("http://localhost:8809"), false));
        assert!(!origin_ok(None, true));
    }
    #[test]
    fn bad_video_is_ignored() {
        assert!(parse_video(&[]).is_none());
        assert!(parse_video(&[255, 255, 255, 255, 1, 2]).is_none());
    }
}
