#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]
mod engine;
mod fx;
mod hub;
mod reverb;
mod room;
mod rt;
mod server;
mod synth;
mod tone;
mod wav;
#[cfg(target_os = "macos")]
mod mac;
#[cfg(any(windows, target_os = "macos"))]
mod window;

use crossbeam_channel::unbounded;

fn main() {
    let fake = std::env::var_os("AOJ_FAKE").is_some();
    let hub = hub::Hub::new();
    let (tx, rx) = unbounded();
    let served = server::spawn(hub.clone(), tx.clone(), fake);
    #[cfg(any(windows, target_os = "macos"))]
    {
        window::run(hub, tx, rx, fake, served.is_err());
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = tx;
        served.expect("port in use");
        engine::run(hub, rx, fake);
    }
}
