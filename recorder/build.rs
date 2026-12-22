fn main() {
    println!("cargo:rerun-if-changed=icon.ico");
    #[cfg(windows)]
    {
        let mut r = winresource::WindowsResource::new();
        r.set_icon("icon.ico").set("ProductName", "AOJ Recorder").set("FileDescription", "AOJ Recorder");
        r.compile().expect("resource");
    }
}
