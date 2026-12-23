//! Pictures for the window: small versions of photos, and the real icons of apps and files.
//!
//! The window asks for `kaiju://localhost/<kind>/<path>?size=64`. Only pictures come back,
//! never the bytes of any other file.

use crate::state::path;
use image::codecs::jpeg::JpegEncoder;
use image::{DynamicImage, ImageDecoder, ImageFormat, ImageReader, Limits};
use std::io::Cursor;
use std::path::Path;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex, PoisonError};
use tauri::http::{header, Request, Response, StatusCode};
use tauri::{Runtime, UriSchemeContext, UriSchemeResponder};

/// Photos can need 100 MB each while they are read, so only a few are read at once.
const WORKERS: usize = 2;
const LARGEST: u32 = 2048;

type Job = (String, UriSchemeResponder);

pub fn serve<R: Runtime>(
) -> impl Fn(UriSchemeContext<'_, R>, Request<Vec<u8>>, UriSchemeResponder) + Send + Sync + 'static {
    let (send, receive): (Sender<Job>, Receiver<Job>) = channel();
    let receive = Arc::new(Mutex::new(receive));
    for _ in 0..WORKERS {
        let receive = receive.clone();
        std::thread::spawn(move || loop {
            let job = receive.lock().unwrap_or_else(PoisonError::into_inner).recv();
            let Ok((address, responder)) = job else { return };
            // A broken picture can crash a decoder. The next one should still work.
            let picture = std::panic::catch_unwind(|| picture(&address)).ok().flatten();
            responder.respond(answer(picture));
        });
    }
    move |_, request, responder| {
        let _ = send.send((request.uri().to_string(), responder));
    }
}

fn answer(picture: Option<(Vec<u8>, &'static str)>) -> Response<Vec<u8>> {
    let (status, kind, body) = match picture {
        Some((bytes, kind)) => (StatusCode::OK, kind, bytes),
        None => (StatusCode::NOT_FOUND, "text/plain", vec![]),
    };
    // The address holds the time of the last change, so a changed file has a new address.
    let keep = if status == StatusCode::OK { "private, max-age=86400" } else { "no-store" };
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, kind)
        .header(header::CACHE_CONTROL, keep)
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .body(body)
        .unwrap_or_default()
}

fn picture(address: &str) -> Option<(Vec<u8>, &'static str)> {
    let uri: tauri::http::Uri = address.parse().ok()?;
    let mut parts = uri.path().splitn(3, '/').skip(1);
    let (kind, encoded) = (parts.next()?, parts.next()?);
    let path = path(&unescape(encoded)?).ok()?;
    let size = uri.query()?.split('&').find_map(|pair| pair.strip_prefix("size="))?.parse::<u32>().ok()?;
    let size = size.clamp(16, LARGEST);
    match kind {
        "photo" => photo(&path, size),
        "icon" => icon(&path, size),
        _ => None,
    }
}

fn unescape(text: &str) -> Option<String> {
    let mut bytes = Vec::with_capacity(text.len());
    let mut rest = text.bytes();
    while let Some(byte) = rest.next() {
        if byte == b'%' {
            let digits = [rest.next()?, rest.next()?];
            bytes.push(u8::from_str_radix(std::str::from_utf8(&digits).ok()?, 16).ok()?);
        } else {
            bytes.push(byte);
        }
    }
    String::from_utf8(bytes).ok()
}

fn photo(path: &Path, size: u32) -> Option<(Vec<u8>, &'static str)> {
    let mut reader = ImageReader::open(path).ok()?.with_guessed_format().ok()?;
    let mut limits = Limits::default();
    limits.max_image_width = Some(20_000);
    limits.max_image_height = Some(20_000);
    limits.max_alloc = Some(400 * 1024 * 1024);
    reader.limits(limits);
    let mut decoder = reader.into_decoder().ok()?;
    // Phones store photos sideways and note how to turn them.
    let turn = decoder.orientation().ok();
    let mut photo = DynamicImage::from_decoder(decoder).ok()?;
    if photo.width().max(photo.height()) > size {
        photo = photo.thumbnail(size, size);
    }
    if let Some(turn) = turn {
        photo.apply_orientation(turn);
    }
    if photo.color().has_alpha() {
        return Some((png(&photo)?, "image/png"));
    }
    let mut bytes = Vec::new();
    JpegEncoder::new_with_quality(&mut bytes, 85).encode_image(&photo.to_rgb8()).ok()?;
    Some((bytes, "image/jpeg"))
}

fn png(picture: &DynamicImage) -> Option<Vec<u8>> {
    let mut bytes = Cursor::new(Vec::new());
    picture.write_to(&mut bytes, ImageFormat::Png).ok()?;
    Some(bytes.into_inner())
}

#[cfg(windows)]
fn icon(path: &Path, size: u32) -> Option<(Vec<u8>, &'static str)> {
    let picture = crate::icons::of(path, size.min(256))?;
    Some((png(&DynamicImage::ImageRgba8(picture))?, "image/png"))
}

/// The window falls back to Kaiju's own drawings.
#[cfg(not(windows))]
fn icon(_: &Path, _: u32) -> Option<(Vec<u8>, &'static str)> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::RgbImage;

    fn address(kind: &str, path: &Path, size: u32) -> String {
        let escaped: String = path.to_str().unwrap().bytes().map(|byte| format!("%{byte:02X}")).collect();
        format!("http://kaiju.localhost/{kind}/{escaped}?v=1&size={size}")
    }

    #[test]
    fn photos_come_back_small_and_other_files_do_not_come_back() {
        let dir = tempfile::tempdir().unwrap();
        let photo = dir.path().join("Café 1.png");
        RgbImage::from_pixel(1000, 500, image::Rgb([200, 30, 30])).save(&photo).unwrap();
        let (bytes, kind) = picture(&address("photo", &photo, 100)).unwrap();
        assert_eq!(kind, "image/jpeg");
        let small = image::load_from_memory(&bytes).unwrap();
        assert_eq!((small.width(), small.height()), (100, 50));

        let secret = dir.path().join("secret.png");
        std::fs::write(&secret, "a password").unwrap();
        assert!(picture(&address("photo", &secret, 100)).is_none());
        assert!(picture("http://kaiju.localhost/photo/relative.png?size=9").is_none());
        assert!(picture("http://kaiju.localhost/photo/%E2").is_none());
    }

    #[cfg(windows)]
    #[test]
    fn an_app_shows_its_own_icon() {
        let explorer = Path::new(r"C:\Windows\explorer.exe");
        let (bytes, _) = picture(&address("icon", explorer, 128)).unwrap();
        let icon = image::load_from_memory(&bytes).unwrap().to_rgba8();
        assert_eq!(icon.width(), 128);
        let seen = icon.pixels().filter(|pixel| pixel[3] > 200).count();
        assert!(seen > 1000, "{seen} solid pixels");
        assert!(icon.pixels().any(|pixel| pixel[3] == 0), "the corners should be clear");
    }
}
