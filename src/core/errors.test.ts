import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACTION_TIMEOUT_MS,
  ERROR_TITLES,
  TimeoutError,
  categoryForStatus,
  errorFromThrown,
  networkError,
  timeoutError,
  withTimeout,
} from "./errors";

describe("categoryForStatus", () => {
  it.each([
    [400, "validation"],
    [401, "invalid_credentials"],
    [403, "forbidden"],
    [404, "not_found"],
    [406, "validation"],
    [409, "conflict"],
    [422, "validation"],
    [429, "rate_limited"],
    [500, "upstream"],
    [503, "upstream"],
    [418, "unknown"],
  ])("CORE-6.5 maps %i to %s", (status, category) => {
    expect(categoryForStatus(status)).toBe(category);
  });
});

describe("error helpers", () => {
  it("CORE-5.8 sets the action time limit to 60 seconds", () => {
    expect(ACTION_TIMEOUT_MS).toBe(60_000);
  });

  it("CORE-5.8 describes a timeout in plain language", () => {
    expect(timeoutError(60_000)).toEqual({
      category: "timeout",
      messages: ["The provider did not respond within 60 seconds."],
    });
  });

  it("CORE-6.5 shows a system error code but not the original message", () => {
    const cause = Object.assign(new Error("connect ECONNREFUSED https://user:pw@host"), { code: "ECONNREFUSED" });
    const error = networkError(new TypeError("fetch failed", { cause }));
    expect(error.category).toBe("network");
    expect(error.messages[0]).toContain("(ECONNREFUSED)");
    expect(error.messages.join(" ")).not.toContain("pw@host");
  });

  it("CORE-6.5 maps thrown values to categories", () => {
    expect(errorFromThrown(new TimeoutError(60_000)).category).toBe("timeout");
    expect(errorFromThrown(new TypeError("fetch failed")).category).toBe("network");
    expect(errorFromThrown(Object.assign(new Error("x"), { code: "ENOTFOUND" })).category).toBe("network");
    expect(errorFromThrown(new Error("boom")).category).toBe("unknown");
    expect(errorFromThrown("boom").category).toBe("unknown");
  });

  it("has a title for every category", () => {
    for (const title of Object.values(ERROR_TITLES)) expect(title).toBeTruthy();
  });
});

describe("withTimeout", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("resolves with the result when fn finishes in time", async () => {
    await expect(withTimeout(async () => "ok", 1000)).resolves.toBe("ok");
  });

  it("CORE-5.8 rejects with TimeoutError and aborts the signal when time runs out", async () => {
    let signal: AbortSignal | undefined;
    const promise = withTimeout((s) => {
      signal = s;
      return new Promise(() => {});
    }, 1000);
    const assertion = expect(promise).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
    expect(signal?.aborted).toBe(true);
  });

  it("CORE-5.8 times out even if fn ignores the signal", async () => {
    const promise = withTimeout(() => new Promise((resolve) => setTimeout(resolve, 5000)), 1000);
    const assertion = expect(promise).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it("passes through fn's own errors", async () => {
    await expect(withTimeout(async () => Promise.reject(new Error("boom")), 1000)).rejects.toThrow("boom");
  });

  it("aborts when the parent signal aborts, without calling it a timeout", async () => {
    const parent = new AbortController();
    const promise = withTimeout(() => new Promise(() => {}), 1000, parent.signal);
    const assertion = expect(promise).rejects.not.toBeInstanceOf(TimeoutError);
    parent.abort(new Error("client went away"));
    await assertion;
  });
});
