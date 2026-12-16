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
    expect(parseDraft(`{"body":"a","typedAt":${Date.parse("2026-12-08T00:00:00.000Z")}}`)).toEqual({
      body: "a",
      typedAt: Date.parse("2026-12-08T00:00:00.000Z"),
    });
  });

  it("drops missing or corrupt drafts", () => {
    expect(parseDraft(null)).toBeNull();
    expect(parseDraft("{")).toBeNull();
    expect(parseDraft('{"body":1}')).toBeNull();
  });

  it("drops a draft whose typedAt isn't an epoch time", () => {
    expect(parseDraft('{"body":"a","typedAt":"2026-12-08T00:00:00.000Z"}')).toBeNull();
    expect(parseDraft('{"body":"a","typedAt":1.5}')).toBeNull();
  });
});

describe("shouldOfferRestore", () => {
  const saved = { body: "saved", updatedAt: "2026-12-08T10:00:00.000Z" };

  it("offers a draft typed after the last save", () => {
    expect(
      shouldOfferRestore({ body: "newer", typedAt: Date.parse("2026-12-08T11:00:00.000Z") }, saved),
    ).toBe(true);
  });

  it("ignores a draft older than the last save (e.g. saved later from another device)", () => {
    expect(
      shouldOfferRestore({ body: "older", typedAt: Date.parse("2026-12-08T09:00:00.000Z") }, saved),
    ).toBe(false);
  });

  it("ignores a draft identical to what the server has", () => {
    expect(
      shouldOfferRestore({ body: "saved", typedAt: Date.parse("2026-12-08T11:00:00.000Z") }, saved),
    ).toBe(false);
  });

  it("offers a non-empty draft when the date has no entry yet", () => {
    expect(
      shouldOfferRestore({ body: "x", typedAt: Date.parse("2026-12-08T11:00:00.000Z") }, null),
    ).toBe(true);
    expect(
      shouldOfferRestore({ body: "", typedAt: Date.parse("2026-12-08T11:00:00.000Z") }, null),
    ).toBe(false);
  });

  it("orders by instant, not by how the timestamps are written", () => {
    const savedInJst = { body: "saved", updatedAt: "2026-12-08T19:00:00.000+09:00" };
    expect(
      shouldOfferRestore(
        { body: "newer", typedAt: Date.parse("2026-12-08T11:00:00.000Z") },
        savedInJst,
      ),
    ).toBe(true);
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
    writeDraft("2026-12-08", "body", new Date("2026-12-08T11:00:00.000Z"));
    expect(readDraft("2026-12-08")).toEqual({
      body: "body",
      typedAt: Date.parse("2026-12-08T11:00:00.000Z"),
    });
    clearDraft("2026-12-08");
    expect(readDraft("2026-12-08")).toBeNull();
  });
});
