import { describe, expect, it } from "vite-plus/test";
import { isSameOrigin } from "../src/libraries/origin";

const at = (headers: Record<string, string>) =>
  new Request("https://uta.tkoyasak.dev/sync/2026-12-21", { headers });

describe("isSameOrigin", () => {
  it("passes a same-origin request", () => {
    expect(isSameOrigin(at({ "Sec-Fetch-Site": "same-origin" }))).toBe(true);
    expect(isSameOrigin(at({ Origin: "https://uta.tkoyasak.dev" }))).toBe(true);
  });

  it("refuses a request from another site, even a same-site subdomain", () => {
    expect(isSameOrigin(at({ "Sec-Fetch-Site": "cross-site" }))).toBe(false);
    expect(isSameOrigin(at({ "Sec-Fetch-Site": "same-site" }))).toBe(false);
    expect(isSameOrigin(at({ Origin: "https://evil.example" }))).toBe(false);
    expect(isSameOrigin(at({ Origin: "https://other.tkoyasak.dev" }))).toBe(false);
  });

  it("trusts Sec-Fetch-Site over Origin", () => {
    expect(
      isSameOrigin(at({ "Sec-Fetch-Site": "cross-site", Origin: "https://uta.tkoyasak.dev" })),
    ).toBe(false);
  });

  it("passes a request without either header, which no browser sends", () => {
    expect(isSameOrigin(at({}))).toBe(true);
  });
});
