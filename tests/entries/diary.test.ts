import { applyUpdate, encodeSnapshot, encodeStateAsUpdate, snapshot } from "yjs";
import type { Doc } from "yjs";
import { describe, expect, it } from "vite-plus/test";
import { bodyOf, documentFrom } from "../../src/entities/entries/document";
import { TODAY, decodeBytes, encodeBytes } from "../../src/entities/entries/protocol";
import { todayIn } from "../../src/libraries/date";
import { bodiesToKeep } from "../../worker/history";
import { diaryOnNode } from "../support/sqlite";

const DATE = "2026-01-01";

function setUp() {
  const { diary, database } = diaryOnNode();
  const send = (document: Doc, target = DATE) => {
    const reply = diary.sync(target, {
      has: encodeBytes(encodeSnapshot(snapshot(document))),
      edits: { update: encodeBytes(encodeStateAsUpdate(document)), whole: true },
    });
    if (reply.kind === "synced") {
      applyUpdate(document, decodeBytes(reply.update));
    }
    return reply;
  };
  const history = () => database.prepare("SELECT reason, body FROM history ORDER BY id").all();
  const entries = () => database.prepare("SELECT date, body FROM entries").all();
  return { diary, send, history, entries };
}

function write(document: Doc, body: string): Doc {
  bodyOf(document).delete(0, bodyOf(document).length);
  bodyOf(document).insert(0, body);
  return document;
}

describe("the server's diary", () => {
  it("refuses a date after today and stores nothing", () => {
    const { send, entries } = setUp();
    expect(send(write(documentFrom(undefined), "too early"), "9999-01-01")).toEqual({
      kind: "refused",
      reason: "later-date",
    });
    expect(entries()).toEqual([]);
  });

  it("answers with its own date when asked for today", () => {
    const { send } = setUp();
    expect(send(documentFrom(undefined), TODAY)).toMatchObject({ date: todayIn() });
  });

  it("has no entry for a date that is emptied, and does not bring its text back", () => {
    const { send, entries, history } = setUp();
    const mac = write(documentFrom(undefined), "diary");
    send(mac);
    const staleTab = documentFrom(encodeStateAsUpdate(mac));
    send(write(mac, " \n"));
    expect(entries()).toEqual([]);
    expect(history()).toEqual([{ reason: "delete", body: "diary" }]);
    send(staleTab);
    expect(entries()).toEqual([]);
  });

  it("keeps both sides of edits made apart", () => {
    const { send, entries, history } = setUp();
    const mac = write(documentFrom(undefined), "lunch");
    send(mac);
    const phone = documentFrom(encodeStateAsUpdate(mac));
    bodyOf(mac).insert(5, " at noon");
    send(mac);
    bodyOf(phone).insert(0, "late ");
    send(phone);
    expect(entries()).toEqual([{ date: DATE, body: "late lunch at noon" }]);
    expect(history()).toEqual([
      { reason: "interval", body: "lunch" },
      { reason: "merge-server", body: "lunch at noon" },
      { reason: "merge-device", body: "late lunch" },
    ]);
  });

  it("keeps a long text that another text of the same length replaces", () => {
    const { send, history } = setUp();
    const mac = write(documentFrom(undefined), "short");
    send(mac);
    send(write(mac, "a".repeat(150)));
    send(write(mac, "b".repeat(150)));
    expect(history()).toEqual([
      { reason: "interval", body: "short" },
      { reason: "shrink", body: "a".repeat(150) },
    ]);
  });

  it("changes nothing when the same edits come again", () => {
    const { send, entries, history } = setUp();
    const mac = write(documentFrom(undefined), "once");
    send(mac);
    send(mac);
    expect(entries()).toEqual([{ date: DATE, body: "once" }]);
    expect(history()).toEqual([]);
  });
});

const minutes = (count: number) => count * 60_000;

describe("the bodies kept before a save", () => {
  const saved = { before: "diary", device: undefined, lastKeptAt: 0 };

  it.each([
    ["nothing within 10 minutes of the last kept body", "diary!", 0, minutes(9), []],
    ["the old body after 10 minutes", "diary!", 0, minutes(10), ["interval"]],
    ["nothing when 99 characters go", "d", 99, minutes(1), []],
    ["the old body when 100 characters go", "d", 100, minutes(1), ["shrink"]],
    ["the old body when all of it goes", "", 5, minutes(1), ["delete"]],
  ])("keeps %s", (_, after, removed, now, reasons) => {
    expect(bodiesToKeep({ ...saved, after, removed, now }).map(({ reason }) => reason)).toEqual(
      reasons,
    );
  });
});
