/**
 * CORE-3.6: reject state-changing requests that do not come from the app's own
 * origin. Together with SameSite=Strict cookies this blocks CSRF.
 */
const STATE_CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") return false;
  return origin === new URL(request.url).origin;
}

/** True when the request may proceed: either it is safe (GET/HEAD) or it is same-origin. */
export function passesOriginCheck(request: Request): boolean {
  return !STATE_CHANGING.has(request.method.toUpperCase()) || isSameOrigin(request);
}
