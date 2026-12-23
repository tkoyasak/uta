import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { Conversion } from "../src/features/editor/conversion";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function setUp() {
  const editor = { converting: false };
  const conversion = new Conversion(() => editor.converting);
  const applied: Array<string> = [];
  const apply = (name: string) => conversion.whenIdle(() => applied.push(name));
  return { editor, conversion, applied, apply };
}

it("applies a change at once when the user is not converting", () => {
  const { applied, apply } = setUp();
  apply("change");
  expect(applied).toEqual(["change"]);
});

it("holds changes back until a moment after the conversion, in order", () => {
  const { editor, applied, apply } = setUp();
  editor.converting = true;
  apply("first");
  apply("second");
  vi.advanceTimersByTime(5000);
  editor.converting = false;
  vi.advanceTimersByTime(50);
  expect(applied).toEqual([]);
  vi.advanceTimersByTime(100);
  expect(applied).toEqual(["first", "second"]);
});

it("holds back a change that arrives right after the conversion", () => {
  const { editor, conversion, applied, apply } = setUp();
  editor.converting = true;
  conversion.look();
  editor.converting = false;
  vi.advanceTimersByTime(30);
  apply("change");
  expect(applied).toEqual([]);
  vi.advanceTimersByTime(150);
  expect(applied).toEqual(["change"]);
});

it("waits for the next conversion when it starts within that moment", () => {
  const { editor, applied, apply } = setUp();
  editor.converting = true;
  apply("change");
  editor.converting = false;
  vi.advanceTimersByTime(50);
  editor.converting = true;
  vi.advanceTimersByTime(1000);
  expect(applied).toEqual([]);
  editor.converting = false;
  vi.advanceTimersByTime(200);
  expect(applied).toEqual(["change"]);
});
