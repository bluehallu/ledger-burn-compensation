use ledger_device_sdk::sys;

use crate::commands::Mask;

#[derive(Clone, Copy)]
pub enum Page {
    Help,
    Compensation,
    Inverse,
    White,
    Orientation,
}

impl Page {
    pub fn step(self, forward: bool, has_mask: bool) -> Self {
        use Page::*;
        match (self, forward) {
            (Help, true) if has_mask => Compensation,
            (Help, true) => White,
            (Compensation, true) => Inverse,
            (Inverse, true) => White,
            (White, true) => Orientation,
            (Orientation, true) => Help,
            (Help, false) => Orientation,
            (Orientation, false) => White,
            (White, false) if has_mask => Inverse,
            (White, false) => Help,
            (Inverse, false) => Compensation,
            (Compensation, false) => Help,
        }
    }
}

// One 128 × 16 monochrome strip. Only the finished pixels go on the device.
const fn label(text: &str) -> [u8; 256] {
    assert!(text.is_ascii() && text.len() <= 16);
    let mut strip = [0; 256];
    let left = (128 - text.len() * 8) / 2;
    let mut column = 0;
    while column < text.len() {
        let glyph = font8x8::legacy::BASIC_LEGACY[text.as_bytes()[column] as usize];
        let mut y = 0;
        while y < 8 {
            let x = left + column * 8;
            let byte = (y + 4) * 16 + x / 8;
            strip[byte] |= glyph[y] << (x % 8);
            if x % 8 != 0 {
                strip[byte + 1] |= glyph[y] >> (8 - x % 8);
            }
            y += 1;
        }
        column += 1;
    }
    strip
}

type Lines = [&'static [u8; 256]; 4];

static FIRST_RUN: Lines = [
    &label("L: UP / DOWN"),
    &label("R: White screen"),
    &label("Both: Exit"),
    &label("Web: Load mask"),
];

static HELP: Lines = [
    &label("< Prev    Next >"),
    &label("Both: Exit"),
    &label("Mask > Inverse"),
    &label("White > UP/DOWN"),
];

static SAVE: Lines = [
    &label("Save new mask?"),
    &label("Wear permanent"),
    &label("Both: Save"),
    &label("Either: Cancel"),
];

static ORIENTATION: Lines = [&label("UP"), &[0; 256], &[0; 256], &label("DOWN")];

pub fn clear() {
    // The SDK owns the screen buffer and flushes it on update.
    unsafe {
        sys::screen_clear();
        sys::screen_update();
    }
}

fn draw_strips(strips: impl Iterator<Item = impl AsRef<[u8]>>) -> bool {
    let palette = [0, 0xffffff];
    // Each 256-byte strip fits in a single Speculos BAGL packet.
    unsafe { sys::screen_clear() };
    for (index, strip) in strips.enumerate() {
        let pixels = strip.as_ref();
        debug_assert_eq!(pixels.len(), 256);
        // Both the palette and the strip remain valid through the synchronous call.
        let result = unsafe {
            sys::bagl_hal_draw_bitmap_within_rect(
                0,
                (16 * index) as i32,
                128,
                16,
                2,
                palette.as_ptr(),
                1,
                pixels.as_ptr(),
                2048,
            )
        };
        if result != 0x9000 {
            return false;
        }
    }
    unsafe { sys::screen_update() };
    true
}

pub fn prompt() -> bool {
    draw_strips(SAVE.iter().copied())
}

pub fn show(page: Page, mask: Option<&Mask>) -> bool {
    match (page, mask) {
        (Page::Compensation, Some(bits)) => draw_strips(bits.chunks_exact(256)),
        (Page::Inverse, Some(bits)) => draw_strips(bits.chunks_exact(256).map(|strip| {
            let mut inverse = [0; 256];
            for (out, pixel_byte) in inverse.iter_mut().zip(strip) {
                *out = !pixel_byte;
            }
            inverse
        })),
        (Page::White, _) => draw_strips(core::iter::repeat_n(&[0xff; 256], 4)),
        (Page::Orientation, _) => draw_strips(ORIENTATION.iter().copied()),
        (_, None) => draw_strips(FIRST_RUN.iter().copied()),
        (Page::Help, Some(_)) => draw_strips(HELP.iter().copied()),
    }
}
