// The rule TanStack Start's CSRF middleware applies to server functions, which /sync bypasses.
// Unlike that middleware, a request with neither header passes: browsers send one on every
// cross-site POST and WebSocket, so its absence means a client that holds no ambient cookie.
export function isSameOrigin(request: Request): boolean {
  const site = request.headers.get("Sec-Fetch-Site");
  if (site !== null) {
    return site === "same-origin";
  }
  const origin = request.headers.get("Origin");
  return origin === null || origin === new URL(request.url).origin;
}
