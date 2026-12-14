/**
 * Sessions (CORE-2, CORE-3). Credentials live only inside a sealed (encrypted and
 * signed) HttpOnly cookie: never in a database, a log or browser JavaScript.
 * See specs/core/design.md §4.
 */
import { sealData, unsealData } from "iron-session";
import type { Credentials, SessionInfo } from "@/core/provider";

export const SESSION_COOKIE = "apishow_session";

/** CORE-3.3: end a session after 30 minutes without activity. */
export const IDLE_TIMEOUT_MS = 30 * 60 * 1000;

/** Hard cap on a seal's life, whatever the activity. */
const SEAL_TTL_SECONDS = 12 * 60 * 60;

export interface SessionData {
  providerId: string;
  creds: Credentials;
  info: SessionInfo;
  /** Epoch ms of the last request in this session. */
  lastSeen: number;
}

export type SessionState =
  | { status: "none" }
  | { status: "expired" }
  | { status: "active"; session: SessionData };

export async function sealSession(data: SessionData, secret: string): Promise<string> {
  return sealData(data, { password: secret, ttl: SEAL_TTL_SECONDS });
}

/** Reads and checks the session cookie. A tampered, unreadable or stale cookie is "none" or "expired". */
export async function readSession(request: Request, secret: string, now: number): Promise<SessionState> {
  const seal = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!seal) return { status: "none" };

  let data: unknown;
  try {
    // Returns {} for a seal that fails its integrity check, was sealed with another
    // secret, or is older than the TTL.
    data = await unsealData<SessionData>(seal, { password: secret, ttl: SEAL_TTL_SECONDS });
  } catch {
    return { status: "none" };
  }
  if (!isSessionData(data)) return { status: "none" };
  if (now - data.lastSeen > IDLE_TIMEOUT_MS) return { status: "expired" };
  return { status: "active", session: data };
}

/** Cookie attributes: HttpOnly, SameSite=Strict, no Max-Age (dies with the browser, CORE-3.3). */
export function sessionCookie(seal: string, request: Request): string {
  return serialize(SESSION_COOKIE, seal, request);
}

export function clearedSessionCookie(request: Request): string {
  return serialize(SESSION_COOKIE, "", request) + "; Max-Age=0";
}

function serialize(name: string, value: string, request: Request): string {
  const parts = [`${name}=${value}`, "Path=/", "HttpOnly", "SameSite=Strict"];
  if (wantsSecureCookie(request)) parts.push("Secure");
  return parts.join("; ");
}

/** Secure everywhere except plain-HTTP localhost, where browsers would drop it. */
function wantsSecureCookie(request: Request): boolean {
  const { protocol, hostname } = new URL(request.url);
  const local = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  return protocol === "https:" || !local;
}

export function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim() || undefined;
  }
  return undefined;
}

function isSessionData(value: unknown): value is SessionData {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<SessionData>;
  return (
    typeof v.providerId === "string" &&
    typeof v.lastSeen === "number" &&
    !!v.creds &&
    typeof v.creds === "object" &&
    !!v.info &&
    typeof v.info === "object"
  );
}
