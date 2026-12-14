import { describe, expect, it } from "vitest";
import {
  IDLE_TIMEOUT_MS,
  SESSION_COOKIE,
  clearedSessionCookie,
  readCookie,
  readSession,
  sealSession,
  sessionCookie,
  type SessionData,
} from "./session";

const SECRET = "test-secret-that-is-at-least-32-characters-long";
const NOW = 1_800_000_000_000;
const DATA: SessionData = {
  providerId: "fake",
  creds: { apiKey: "fake-key-123", environment: "test" },
  info: { environment: "test", label: "fake…123", attributes: {} },
  lastSeen: NOW,
};

function requestWith(cookie?: string, url = "http://localhost:3000/api/session") {
  return new Request(url, { headers: cookie ? { cookie } : {} });
}

describe("session", () => {
  it("CORE-3.2 seals the credentials so they are not readable in the cookie", async () => {
    const seal = await sealSession(DATA, SECRET);
    expect(seal).not.toContain("fake-key-123");
    expect(Buffer.from(seal, "base64").toString("latin1")).not.toContain("fake-key-123");
  });

  it("round-trips an active session", async () => {
    const seal = await sealSession(DATA, SECRET);
    const state = await readSession(requestWith(`${SESSION_COOKIE}=${seal}`), SECRET, NOW + 1000);
    expect(state).toEqual({ status: "active", session: DATA });
  });

  it("CORE-3.3 expires a session idle for more than 30 minutes", async () => {
    const seal = await sealSession(DATA, SECRET);
    const req = requestWith(`${SESSION_COOKIE}=${seal}`);
    expect((await readSession(req, SECRET, NOW + IDLE_TIMEOUT_MS)).status).toBe("active");
    expect((await readSession(req, SECRET, NOW + IDLE_TIMEOUT_MS + 1)).status).toBe("expired");
  });

  it("treats a missing, tampered or foreign cookie as no session", async () => {
    const seal = await sealSession(DATA, SECRET);
    expect((await readSession(requestWith(), SECRET, NOW)).status).toBe("none");
    // Flip one character of the encrypted payload (5th '*'-separated part of the Iron seal).
    const parts = seal.split("*");
    parts[4] = (parts[4][0] === "A" ? "B" : "A") + parts[4].slice(1);
    const tampered = parts.join("*");
    expect(tampered).not.toBe(seal);
    expect((await readSession(requestWith(`${SESSION_COOKIE}=${tampered}`), SECRET, NOW)).status).toBe("none");
    const other = await sealSession(DATA, "another-secret-that-is-at-least-32-characters");
    expect((await readSession(requestWith(`${SESSION_COOKIE}=${other}`), SECRET, NOW)).status).toBe("none");
  });

  it("CORE-3.2 CORE-3.3 sets an HttpOnly, SameSite=Strict session cookie without Max-Age", () => {
    const cookie = sessionCookie("SEAL", requestWith(undefined, "https://app.example.com/api/session"));
    expect(cookie).toBe(`${SESSION_COOKIE}=SEAL; Path=/; HttpOnly; SameSite=Strict; Secure`);
    expect(cookie).not.toMatch(/Max-Age|Expires/i);
  });

  it("omits Secure only on plain-HTTP localhost", () => {
    expect(sessionCookie("S", requestWith())).not.toContain("Secure");
    expect(sessionCookie("S", requestWith(undefined, "http://app.internal/api"))).toContain("Secure");
  });

  it("CORE-2.7 clears the cookie", () => {
    expect(clearedSessionCookie(requestWith())).toBe(
      `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`,
    );
  });

  it("reads one cookie among several", () => {
    expect(readCookie("a=1; apishow_session=abc=; b=2", "apishow_session")).toBe("abc=");
    expect(readCookie("a=1", "apishow_session")).toBeUndefined();
    expect(readCookie(null, "x")).toBeUndefined();
  });
});
