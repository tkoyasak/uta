import { describe, expect, it } from "vite-plus/test";
import { sessionOf } from "../src/entities/entries/session";

describe("sessionOf", () => {
  it("calls the session lapsed when Access redirects the request to its login page", () => {
    expect(sessionOf({ type: "opaqueredirect", status: 0 })).toBe("lapsed");
  });

  it("calls the session lapsed when Access refuses the request outright", () => {
    expect(sessionOf({ type: "basic", status: 403 })).toBe("lapsed");
  });

  it("calls the session open when the Worker answers", () => {
    expect(sessionOf({ type: "basic", status: 200 })).toBe("open");
    expect(sessionOf({ type: "basic", status: 404 })).toBe("open");
  });
});
