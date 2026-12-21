import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  clearDraft,
  parseDraft,
  readDraft,
  shouldOfferRestore,
  writeDraft,
} from "../src/features/editor/draft";

describe("parseDraft", () => {
  it("reads a stored draft", () => {
    expect(parseDraft('{"body":"a"}')).toEqual({ body: "a" });
  });

  it("reads a draft stored with the typedAt that earlier versions wrote", () => {
    expect(
      parseDraft(`{"body":"a","typedAt":${Date.parse("2026-12-08T00:00:00.000Z")}}`)?.body,
    ).toBe("a");
  });

  it("drops missing or corrupt drafts", () => {
    expect(parseDraft(null)).toBeNull();
    expect(parseDraft("{")).toBeNull();
    expect(parseDraft('{"body":1}')).toBeNull();
  });
});

describe("shouldOfferRestore", () => {
  const saved = { body: "saved", updatedAt: "2026-12-08T10:00:00.000Z" };

  it("offers a draft that differs from what the server has", () => {
    expect(shouldOfferRestore({ body: "newer" }, saved)).toBe(true);
  });

  it("offers a differing draft whatever the device clock said when it was typed", () => {
    // A device clock behind the server's used to make an unsaved draft look older than the last save.
    expect(shouldOfferRestore({ body: "typed on a slow clock" }, saved)).toBe(true);
  });

  it("ignores a draft identical to what the server has", () => {
    expect(shouldOfferRestore({ body: "saved" }, saved)).toBe(false);
  });

  it("offers a non-empty draft when the date has no entry yet", () => {
    expect(shouldOfferRestore({ body: "x" }, null)).toBe(true);
    expect(shouldOfferRestore({ body: "" }, null)).toBe(false);
  });

  it("does nothing without a draft", () => {
    expect(shouldOfferRestore(null, saved)).toBe(false);
  });
});

describe("draft storage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps going when localStorage is full", () => {
    const quotaExceeded = new DOMException("full", "QuotaExceededError");
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw quotaExceeded;
      },
      removeItem: () => {},
    });
    expect(() => writeDraft("2026-12-08", "body")).not.toThrow();
  });

  it("acts as if there were no draft when localStorage is blocked", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
      removeItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
    });
    expect(readDraft("2026-12-08")).toBeNull();
    expect(() => writeDraft("2026-12-08", "body")).not.toThrow();
    expect(() => clearDraft("2026-12-08")).not.toThrow();
  });

  it("stores, reads back and clears a draft", () => {
    const items = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
      removeItem: (key: string) => items.delete(key),
    });
    writeDraft("2026-12-08", "body");
    expect(readDraft("2026-12-08")).toEqual({ body: "body" });
    clearDraft("2026-12-08");
    expect(readDraft("2026-12-08")).toBeNull();
  });
});
