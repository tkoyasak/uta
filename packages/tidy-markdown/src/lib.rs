//! tidy's Markdown formatter as four raw wasm exports. JS writes UTF-8 into the input buffer, calls `format`, and
//! reads `output_len` bytes at `output_ptr`. Both buffers live across calls, so a warm call allocates only inside
//! tidy.
//!
//! Raw exports rather than wasm-bindgen or dprint's plugin protocol: either adds glue and a per-call cost, and this
//! module has one string in and one string out.

use std::cell::RefCell;

thread_local! {
  static INPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
  static OUTPUT: RefCell<String> = const { RefCell::new(String::new()) };
}

/// Grows the input buffer to `len` bytes and returns where JS should write.
#[unsafe(no_mangle)]
pub extern "C" fn input_ptr(len: usize) -> *mut u8 {
  INPUT.with_borrow_mut(|input| {
    input.resize(len, 0);
    input.as_mut_ptr()
  })
}

/// Formats the first `len` bytes of the input buffer. Returns 0 if the output is the input, 1 if it differs, and 2
/// if the input is not UTF-8.
#[unsafe(no_mangle)]
pub extern "C" fn format(len: usize) -> u32 {
  INPUT.with_borrow(|input| {
    let Ok(source) = std::str::from_utf8(&input[..len]) else {
      return 2;
    };
    let output = tidy::markdown::format(source, &tidy::markdown::Options::default());
    let changed = output != source;
    OUTPUT.set(output);
    u32::from(changed)
  })
}

#[unsafe(no_mangle)]
pub extern "C" fn output_ptr() -> *const u8 {
  OUTPUT.with_borrow(|output| output.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn output_len() -> usize {
  OUTPUT.with_borrow(|output| output.len())
}
