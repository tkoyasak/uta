type Exports = {
  memory: WebAssembly.Memory;
  input_ptr: (len: number) => number;
  format: (len: number) => number;
  output_ptr: () => number;
  output_len: () => number;
};

export interface MarkdownFormatter {
  format(text: string): string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Compiles tidy_markdown.wasm from a fetch of it, served as application/wasm. */
export async function loadFormatter(
  wasm: Response | PromiseLike<Response>,
): Promise<MarkdownFormatter> {
  const module = await WebAssembly.compileStreaming(wasm);
  let exports = instantiate(module);
  return {
    format(text) {
      try {
        return format(exports, text);
      } catch (error) {
        // A trap leaves tidy's buffers borrowed, so every later call would trap too.
        exports = instantiate(module);
        throw error;
      }
    },
  };
}

function instantiate(module: WebAssembly.Module): Exports {
  const { exports } = new WebAssembly.Instance(module);
  if (!isExports(exports)) {
    throw new Error("tidy_markdown: the wasm lacks the expected exports");
  }
  return exports;
}

function isExports(exports: WebAssembly.Exports): exports is Exports {
  const functions = ["input_ptr", "format", "output_ptr", "output_len"];
  return (
    functions.every((name) => typeof exports[name] === "function") &&
    exports.memory !== undefined &&
    "buffer" in exports.memory
  );
}

function format(wasm: Exports, text: string): string {
  // UTF-8 takes at most 3 bytes per UTF-16 code unit.
  const room = text.length * 3;
  const ptr = wasm.input_ptr(room);
  // Views are made after each call: growing the memory detaches the old buffer.
  const { written } = encoder.encodeInto(text, new Uint8Array(wasm.memory.buffer, ptr, room));
  const result = wasm.format(written);
  if (result === 0) {
    return text;
  }
  if (result === 2) {
    throw new Error("tidy_markdown: input is not UTF-8");
  }
  return decoder.decode(new Uint8Array(wasm.memory.buffer, wasm.output_ptr(), wasm.output_len()));
}
