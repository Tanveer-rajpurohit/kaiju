//! Icons from Windows itself. Each function frees what it was given.

use image::RgbaImage;
use std::os::windows::ffi::OsStrExt;
use std::path::Path;
use std::ptr::{null, null_mut};
use windows_sys::Win32::Graphics::Gdi::{
    DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
    DIB_RGB_COLORS, HBITMAP,
};
use windows_sys::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
use windows_sys::Win32::UI::Shell::{
    AssocQueryStringW, SHDefExtractIconW, SHGetFileInfoW, ASSOCF_NONE, ASSOCSTR_DEFAULTICON, SHFILEINFOW,
    SHGFI_ICON, SHGFI_ICONLOCATION, SHGFI_LARGEICON,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, HICON, ICONINFO};

fn wide(text: impl AsRef<std::ffi::OsStr>) -> Vec<u16> {
    text.as_ref().encode_wide().chain([0]).collect()
}

fn text(buffer: &[u16]) -> String {
    let end = buffer.iter().position(|unit| *unit == 0).unwrap_or(buffer.len());
    String::from_utf16_lossy(&buffer[..end])
}

/// Shortcuts are only understood on a thread that has started COM.
struct Com(bool);

impl Com {
    fn start() -> Self {
        Com(unsafe { CoInitializeEx(null(), COINIT_APARTMENTTHREADED as u32) } >= 0)
    }
}

impl Drop for Com {
    fn drop(&mut self) {
        if self.0 {
            unsafe { CoUninitialize() };
        }
    }
}

/// The icon Explorer would show, as sharp as the file has it.
pub fn of(path: &Path, size: u32) -> Option<RgbaImage> {
    let _com = Com::start();
    let extension = path.extension().unwrap_or_default().to_string_lossy().to_lowercase();
    // Windows finds a shortcut's icon by going to where it points.
    if matches!(extension.as_str(), "lnk" | "url" | "appref-ms") && leads_away(path) {
        return None;
    }
    let own = match extension.as_str() {
        "exe" | "ico" => from_file(&path.to_string_lossy(), 0, size),
        "lnk" | "url" | "appref-ms" => location(path).and_then(|(file, index)| from_file(&file, index, size)),
        "" => None,
        _ => registered(&format!(".{extension}")).and_then(|(file, index)| from_file(&file, index, size)),
    };
    own.or_else(|| plain(path))
}

/// Whether a shortcut names another computer, as its target or as the place of its icon. Asking
/// that computer for anything would send it the user's sign-in, so when in doubt the answer is yes.
fn leads_away(shortcut: &Path) -> bool {
    const LARGEST: u64 = 1024 * 1024;
    let small = shortcut.symlink_metadata().is_ok_and(|about| about.is_file() && about.len() <= LARGEST);
    let Some(bytes) = small.then(|| std::fs::read(shortcut).ok()).flatten() else { return true };
    let slash = |byte: u8| byte == b'\\' || byte == b'/';
    // Two slashes in a row start a network path, unless they follow a colon as in `https://`.
    let narrow = (1..bytes.len()).any(|at| {
        slash(bytes[at - 1]) && slash(bytes[at]) && (at < 2 || !matches!(bytes[at - 2], b':' | b'\\' | b'/'))
    });
    let wide = (3..bytes.len()).any(|at| {
        let pair = slash(bytes[at - 3]) && bytes[at - 2] == 0 && slash(bytes[at - 1]) && bytes[at] == 0;
        pair && (at < 5 || !(bytes[at - 5] == b':' && bytes[at - 4] == 0))
    });
    let plain: Vec<u8> = bytes.iter().filter(|byte| **byte != 0).map(u8::to_ascii_lowercase).collect();
    narrow || wide || plain.windows(5).any(|part| part == b"file:")
}

/// Where the icon of a shortcut is kept.
fn location(path: &Path) -> Option<(String, i32)> {
    let mut info: SHFILEINFOW = unsafe { std::mem::zeroed() };
    let bytes = size_of::<SHFILEINFOW>() as u32;
    let found = unsafe { SHGetFileInfoW(wide(path).as_ptr(), 0, &mut info, bytes, SHGFI_ICONLOCATION) };
    let file = text(&info.szDisplayName);
    (found != 0 && !file.is_empty() && file != "*").then_some((file, info.iIcon))
}

/// The icon of the app that opens this type, written as `C:\app.exe,-3`.
fn registered(extension: &str) -> Option<(String, i32)> {
    let mut buffer = [0u16; 1024];
    let mut length = buffer.len() as u32;
    let result = unsafe {
        AssocQueryStringW(
            ASSOCF_NONE as _,
            ASSOCSTR_DEFAULTICON,
            wide(extension).as_ptr(),
            null(),
            buffer.as_mut_ptr(),
            &mut length,
        )
    };
    let place = text(&buffer);
    // `%1` means that each file has its own, and `@{` belongs to Store apps.
    if result != 0 || place.is_empty() || place.contains('%') || place.starts_with('@') {
        return None;
    }
    match place.rsplit_once(',') {
        Some((file, index)) if index.trim().parse::<i32>().is_ok() => {
            Some((file.trim_matches('"').to_owned(), index.trim().parse().ok()?))
        }
        _ => Some((place.trim_matches('"').to_owned(), 0)),
    }
}

fn from_file(file: &str, index: i32, size: u32) -> Option<RgbaImage> {
    // Asking another computer for an icon would send it the user's sign-in.
    if file.replace('/', r"\").starts_with(r"\\") {
        return None;
    }
    let mut icon: HICON = null_mut();
    let result = unsafe { SHDefExtractIconW(wide(file).as_ptr(), index, 0, &mut icon, null_mut(), size) };
    if result != 0 || icon.is_null() {
        return None;
    }
    take(icon)
}

/// Works for everything, but only at 32 pixels.
fn plain(path: &Path) -> Option<RgbaImage> {
    let mut info: SHFILEINFOW = unsafe { std::mem::zeroed() };
    let bytes = size_of::<SHFILEINFOW>() as u32;
    let flags = SHGFI_ICON | SHGFI_LARGEICON;
    let found = unsafe { SHGetFileInfoW(wide(path).as_ptr(), 0, &mut info, bytes, flags) };
    if found == 0 || info.hIcon.is_null() {
        return None;
    }
    take(info.hIcon)
}

/// Copies the pixels and frees the icon.
fn take(icon: HICON) -> Option<RgbaImage> {
    let mut parts: ICONINFO = unsafe { std::mem::zeroed() };
    let known = unsafe { GetIconInfo(icon, &mut parts) } != 0;
    let picture = known.then(|| pixels(parts.hbmColor, parts.hbmMask)).flatten();
    unsafe {
        if known {
            DeleteObject(parts.hbmColor as _);
            DeleteObject(parts.hbmMask as _);
        }
        DestroyIcon(icon);
    }
    picture
}

fn pixels(colour: HBITMAP, mask: HBITMAP) -> Option<RgbaImage> {
    if colour.is_null() {
        return None;
    }
    let mut about: BITMAP = unsafe { std::mem::zeroed() };
    if unsafe { GetObjectW(colour as _, size_of::<BITMAP>() as i32, (&raw mut about).cast()) } == 0 {
        return None;
    }
    let (width, height) = (u32::try_from(about.bmWidth).ok()?, u32::try_from(about.bmHeight).ok()?);
    if width == 0 || height == 0 || width > 1024 || height > 1024 {
        return None;
    }
    let mut bytes = read(colour, width, height)?;
    // Old icons have no transparency of their own, only a mask: white means clear.
    if bytes.as_chunks::<4>().0.iter().all(|pixel| pixel[3] == 0) {
        let mask = read(mask, width, height)?;
        for (pixel, mask) in bytes.as_chunks_mut::<4>().0.iter_mut().zip(mask.as_chunks::<4>().0) {
            pixel[3] = if mask[0] == 0 { 255 } else { 0 };
        }
    }
    for pixel in bytes.as_chunks_mut::<4>().0 {
        pixel.swap(0, 2);
    }
    RgbaImage::from_raw(width, height, bytes)
}

fn read(bitmap: HBITMAP, width: u32, height: u32) -> Option<Vec<u8>> {
    let mut bytes = vec![0u8; width as usize * height as usize * 4];
    let mut info: BITMAPINFO = unsafe { std::mem::zeroed() };
    info.bmiHeader = BITMAPINFOHEADER {
        biSize: size_of::<BITMAPINFOHEADER>() as u32,
        biWidth: width as i32,
        // Negative means the first row is the top one.
        biHeight: -(height as i32),
        biPlanes: 1,
        biBitCount: 32,
        biCompression: BI_RGB as _,
        ..unsafe { std::mem::zeroed() }
    };
    let lines = unsafe {
        let screen = GetDC(null_mut());
        let lines =
            GetDIBits(screen, bitmap, 0, height, bytes.as_mut_ptr().cast(), &mut info, DIB_RGB_COLORS);
        ReleaseDC(null_mut(), screen);
        lines
    };
    (lines as u32 == height).then_some(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shortcuts_to_other_computers_are_never_asked_for_an_icon() {
        let dir = tempfile::tempdir().unwrap();
        let wide = |text: &str| text.encode_utf16().flat_map(u16::to_le_bytes).collect::<Vec<u8>>();
        let web = "[InternetShortcut]\r\nURL=https://example.com/\r\n";
        for (name, bytes, away) in [
            ("a.url", format!("{web}IconFile=\\\\example.invalid\\x.ico").into_bytes(), true),
            ("b.url", format!("{web}IconFile=//example.invalid/x.ico").into_bytes(), true),
            ("c.url", format!("{web}IconFile=/\\example.invalid\\x.ico").into_bytes(), true),
            ("d.url", b"[InternetShortcut]\r\nURL=FILE://example.invalid/x".to_vec(), true),
            ("e.lnk", [b"L\0\0\0".to_vec(), wide(r"\\example.invalid\share\x.exe")].concat(), true),
            (
                "f.lnk",
                [b"L\0\0\0".to_vec(), wide(r"C:\Apps\x.exe --app=https://example.com")].concat(),
                false,
            ),
            ("g.url", format!("{web}IconFile=C:\\Apps\\x.ico").into_bytes(), false),
        ] {
            let path = dir.path().join(name);
            std::fs::write(&path, bytes).unwrap();
            assert_eq!(leads_away(&path), away, "{name}");
        }
    }
}
