//! 스튜디오(웹 페이지)와 프로그램 창에 소식을 보내는 곳.
use crossbeam_channel::Sender;
use parking_lot::Mutex;
use serde_json::Value;
use std::sync::Arc;

pub enum Out {
    Text(String),
    Bin(Vec<u8>),
    /// 녹음한 소리 한 조각 (ch 번째 트랙의 from 부터 to 까지). 보낼 때 바로 바이트로 바꿔서 메모리를 아껴요
    Pcm { d: Arc<Vec<Vec<f32>>>, ch: usize, from: usize, to: usize },
}

/// 화면이나 스튜디오에서 엔진으로 가는 명령
pub enum Cmd {
    Json(Value),
    Guide(crate::rt::Guide, String),
    Video { take: u64, mime: String, vt0: f64, data: Vec<u8> },
    /// 디렉터 목소리 (모노)
    Talk(Vec<f32>),
    StudioHello,
    StudioGone,
}

type UiFn = Box<dyn Fn(String) + Send + Sync>;

#[derive(Default)]
pub struct Hub {
    /// 지금 연결된 스튜디오 (마지막에 연결한 창 하나만)
    studio: Mutex<Option<(u64, Sender<Out>)>>,
    ui: Mutex<Option<UiFn>>,
}

impl Hub {
    pub fn new() -> Arc<Self> {
        Arc::new(Hub::default())
    }
    pub fn set_ui(&self, f: UiFn) {
        *self.ui.lock() = Some(f);
    }
    pub fn set_studio(&self, id: u64, tx: Sender<Out>) {
        if let Some((_, old)) = self.studio.lock().replace((id, tx)) {
            let _ = old.send(Out::Text(r#"{"t":"replaced"}"#.into()));
        }
    }
    /// 이 연결이 지금 쓰는 스튜디오였으면 지우고 true
    pub fn drop_studio(&self, id: u64) -> bool {
        let mut s = self.studio.lock();
        if s.as_ref().is_some_and(|x| x.0 == id) {
            *s = None;
            return true;
        }
        false
    }
    pub fn has_studio(&self) -> bool {
        self.studio.lock().is_some()
    }
    pub fn to_studio(&self, o: Out) -> bool {
        self.studio.lock().as_ref().is_some_and(|s| s.1.send(o).is_ok())
    }
    pub fn to_ui(&self, s: String) {
        if let Some(f) = self.ui.lock().as_ref() {
            f(s)
        }
    }
    pub fn all(&self, v: &Value) {
        let s = v.to_string();
        self.to_studio(Out::Text(s.clone()));
        self.to_ui(s);
    }
}
