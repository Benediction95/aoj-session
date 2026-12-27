//! 맥에서만 필요한 것: 마이크 허락, 메뉴, 쉬는 동안 느려지지 않게 하기.
use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::Bool;
use objc2::{class, msg_send, sel, MainThreadMarker};
use objc2_app_kit::{NSApplication, NSMenu, NSMenuItem};
use objc2_foundation::{NSActivityOptions, NSProcessInfo, NSString};
use std::time::Duration;

#[link(name = "AVFoundation", kind = "framework")]
extern "C" {}

#[derive(PartialEq, Clone, Copy)]
pub enum Mic {
    /// 아직 묻지 않음
    Ask,
    /// 꺼져 있음
    Off,
    On,
}

fn audio() -> Retained<NSString> {
    NSString::from_str("soun") // AVMediaTypeAudio
}

/// 마이크(오디오 인터페이스 입력)를 써도 되는지
pub fn mic() -> Mic {
    let s: isize = unsafe { msg_send![class!(AVCaptureDevice), authorizationStatusForMediaType: &*audio()] };
    match s {
        0 => Mic::Ask,
        3 => Mic::On,
        _ => Mic::Off,
    }
}

/// 맥의 허락 창을 띄우고 답할 때까지 기다림 (엔진 쓰레드에서 부름)
pub fn ask_mic() {
    let (tx, rx) = crossbeam_channel::bounded::<()>(1);
    let done = RcBlock::new(move |_ok: Bool| {
        let _ = tx.try_send(());
    });
    let _: () = unsafe { msg_send![class!(AVCaptureDevice), requestAccessForMediaType: &*audio(), completionHandler: &*done] };
    let _ = rx.recv_timeout(Duration::from_secs(600));
}

/// 창이 뜰 때 한 번 (주 쓰레드)
pub fn setup() {
    // 스튜디오를 보느라 이 창이 가려져도 맥이 이 프로그램을 재우지 않게 함
    let why = NSString::from_str("recording");
    let token = NSProcessInfo::processInfo().beginActivityWithOptions_reason(NSActivityOptions::UserInitiatedAllowingIdleSystemSleep | NSActivityOptions::LatencyCritical, &why);
    std::mem::forget(token);

    // 메뉴가 없으면 Command+Q 로 끌 수 없음
    let Some(mt) = MainThreadMarker::new() else { return };
    let app = NSApplication::sharedApplication(mt);
    let item = |title: &str, act, key: &str| unsafe { NSMenuItem::initWithTitle_action_keyEquivalent(mt.alloc(), &NSString::from_str(title), Some(act), &NSString::from_str(key)) };
    let menu = NSMenu::new(mt);
    menu.addItem(&item("AOJ Recorder 가리기", sel!(hide:), "h"));
    menu.addItem(&item("창 줄이기", sel!(performMiniaturize:), "m"));
    menu.addItem(&NSMenuItem::separatorItem(mt));
    menu.addItem(&item("AOJ Recorder 종료", sel!(terminate:), "q"));
    let top = NSMenuItem::new(mt);
    top.setSubmenu(Some(&menu));
    let bar = NSMenu::new(mt);
    bar.addItem(&top);
    app.setMainMenu(Some(&bar));
}
