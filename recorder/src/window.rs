//! 프로그램 창 (윈도우, 맥). 화면(ui.html)은 프로그램 안에 들어 있고, 엔진과는 창 안에서 바로 주고받아요.
use crate::hub::{Cmd, Hub};
use crossbeam_channel::{Receiver, Sender};
use std::borrow::Cow;
use std::sync::Arc;
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::window::{Icon, WindowBuilder};
use wry::http::Response;
use wry::{PermissionKind, PermissionResponse, WebContext, WebViewBuilder};
#[cfg(windows)]
use {std::os::windows::process::CommandExt, wry::WebViewBuilderExtWindows};

const UI: &str = include_str!("ui.html");
const BUSY: &str = "<meta charset=utf-8><body style='background:#0b0c14;color:#e6e8f7;font:16px sans-serif;display:grid;place-items:center;height:90vh'>AOJ Recorder가 이미 켜져 있어요. 이 창은 닫아 주세요.";

#[cfg(windows)]
const NO_VIEW: &str = "AOJ Recorder - 화면을 열 수 없어요 (Microsoft Edge WebView2를 설치해 주세요)";
#[cfg(not(windows))]
const NO_VIEW: &str = "AOJ Recorder - 화면을 열 수 없어요";

/// 시험 때만: 맥에는 가짜 카메라가 없어서, 움직이는 그림을 카메라처럼 써요
#[cfg(target_os = "macos")]
const FAKE_CAM: &str = r#"(()=>{const real=!!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia);
const c=document.createElement('canvas');c.width=1280;c.height=720;const g=c.getContext('2d');let n=0;
setInterval(()=>{for(let i=0;i<60;i++){g.fillStyle=`hsl(${(n*7+i*31)%360} 70% 50%)`;g.fillRect((i*97+n*13)%1280,(i*53+n*7)%720,160,90)}n++},33);
const f=async()=>c.captureStream(30);if(real)MediaDevices.prototype.getUserMedia=f;
addEventListener('load',()=>ipc.postMessage(JSON.stringify({t:'dbg',secure:isSecureContext,camera:real,mp4:MediaRecorder.isTypeSupported('video/mp4;codecs=avc1')})))})()"#;

/// 스튜디오의 "프로그램 열기" 버튼이 쓰는 주소(aoj-recorder:)를 이 사용자 계정에 등록 (맥은 Info.plist 가 대신함)
#[cfg(windows)]
fn register_link() {
    let Ok(exe) = std::env::current_exe() else { return };
    let exe = exe.display().to_string();
    let key = r"HKCU\Software\Classes\aoj-recorder";
    let reg = |args: &[&str]| {
        let _ = std::process::Command::new("reg").arg("add").args(args).arg("/f").creation_flags(0x0800_0000).output();
    };
    reg(&[key, "/ve", "/d", "URL:AOJ Recorder"]);
    reg(&[key, "/v", "URL Protocol", "/d", ""]);
    reg(&[&format!(r"{key}\shell\open\command"), "/ve", "/d", &format!("\"{exe}\"")]);
}

pub fn run(hub: Arc<Hub>, tx: Sender<Cmd>, rx: Receiver<Cmd>, fake: bool, busy: bool) {
    let ev = EventLoopBuilder::<String>::with_user_event().build();
    let proxy = ev.create_proxy();
    let window = WindowBuilder::new()
        .with_title("AOJ Recorder")
        .with_theme(Some(tao::window::Theme::Dark))
        .with_inner_size(LogicalSize::new(980.0, 720.0))
        .with_min_inner_size(LogicalSize::new(720.0, 560.0))
        .with_window_icon(Icon::from_rgba(include_bytes!("../icon64.rgba").to_vec(), 64, 64).ok())
        .build(&ev)
        .expect("window");
    #[cfg(target_os = "macos")]
    crate::mac::setup();

    let data = dirs::data_local_dir().map(|d| d.join("AOJ Recorder"));
    let mut ctx = WebContext::new(data);
    let b = WebViewBuilder::new_with_web_context(&mut ctx);
    let view = if busy {
        b.with_html(BUSY).build(&window)
    } else {
        #[cfg(windows)]
        std::thread::spawn(register_link);
        let ui = std::sync::Mutex::new(proxy);
        hub.set_ui(Box::new(move |s| {
            let _ = ui.lock().map(|p| p.send_event(s));
        }));
        std::thread::spawn(move || crate::engine::run(hub, rx, fake));
        let (tx1, tx2) = (tx.clone(), tx);
        // 시험 때만: 카메라 대신 가짜 화면을 써요
        #[cfg(windows)]
        let b = if fake { b.with_additional_browser_args("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --use-fake-device-for-media-stream") } else { b };
        #[cfg(windows)]
        let b = b.with_https_scheme(true);
        #[cfg(target_os = "macos")]
        let b = if fake { b.with_initialization_script(FAKE_CAM) } else { b };
        // 스튜디오를 보느라 이 창이 가려져도 웹캠 녹화가 느려지지 않게
        b.with_background_throttling(wry::BackgroundThrottlingPolicy::Disabled)
            .with_custom_protocol("aoj".into(), move |_, req| {
                let r = Response::builder();
                if req.method() == "POST" && req.uri().path() == "/video" {
                    let ok = crate::server::parse_video(req.body()).is_some_and(|c| tx1.send(c).is_ok());
                    return r.status(if ok { 200 } else { 400 }).body(Cow::Borrowed(&b""[..])).unwrap();
                }
                r.header("Content-Type", "text/html; charset=utf-8").body(Cow::Borrowed(UI.as_bytes())).unwrap()
            })
            .with_ipc_handler(move |req| {
                if fake && req.body().contains("\"dbg\"") {
                    println!("{}", req.body());
                }
                if let Ok(v) = serde_json::from_str(req.body()) {
                    let _ = tx2.send(Cmd::Json(v));
                }
            })
            .with_permission_handler(|k| match k {
                PermissionKind::Camera => PermissionResponse::Allow,
                _ => PermissionResponse::Deny,
            })
            .with_navigation_handler(|u| u.starts_with("https://aoj.localhost") || u.starts_with("aoj:"))
            .with_background_color((11, 11, 18, 255))
            .with_url("aoj://localhost/")
            .build(&window)
    };
    let view = match view {
        Ok(v) => v,
        Err(_) => {
            window.set_title(NO_VIEW);
            ev.run(move |e, _, flow| {
                *flow = ControlFlow::Wait;
                let _ = &window;
                if let Event::WindowEvent { event: WindowEvent::CloseRequested, .. } = e {
                    *flow = ControlFlow::Exit;
                }
            });
        }
    };
    ev.run(move |e, _, flow| {
        *flow = ControlFlow::Wait;
        let _ = &window;
        match e {
            // 메시지는 JSON 이라 그대로 자바스크립트 값으로 넣어도 안전함
            Event::UserEvent(s) => {
                let _ = view.evaluate_script(&format!("window.onEngine&&onEngine({s})"));
            }
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => *flow = ControlFlow::Exit,
            _ => {}
        }
    });
}
