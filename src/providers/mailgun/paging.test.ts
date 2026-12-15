import { describe, expect, it } from "vitest";
import type { ProviderRequest } from "@/core/provider";
import { applyCursor, nextCursor } from "./paging";

const get = (path: string, query: ProviderRequest["query"] = {}): ProviderRequest => ({ method: "GET", path, query });
const post = (path: string, body: unknown): ProviderRequest => ({ method: "POST", path, query: {}, body });
const next = (req: ProviderRequest, body: unknown) => nextCursor({ status: 200, headers: {}, body }, req).next;
const apply = (req: ProviderRequest, after: string) => applyCursor(req, { after });
const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }));

describe("Mailgun link paging", () => {
  const bounces = get("/v3/a.com/bounces", { limit: "2", term: "jo" });

  it("MG-4.2 follows paging.next and keeps the user's filters", () => {
    const cursor = next(bounces, { items: items(2), paging: { next: "https://api.mailgun.net/v3/a.com/bounces?page=next&address=x%40b.com&limit=2" } });
    expect(cursor).toBe("link:/v3/a.com/bounces?page=next&address=x%40b.com&limit=2");
    expect(apply(bounces, cursor!)).toEqual(get("/v3/a.com/bounces", { limit: "2", term: "jo", page: "next", address: "x@b.com" }));
  });

  it("MG-4.2 reports no next page when the page is empty, although Mailgun still sends a link", () => {
    expect(next(bounces, { items: [], paging: { next: "https://api.mailgun.net/v3/a.com/bounces?page=next" } })).toBeUndefined();
    expect(next(bounces, { items: items(2), paging: {} })).toBeUndefined();
  });

  it("MG-4.2 pages events through their path token, page after page", () => {
    const events = get("/v3/a.com/events", { limit: "2", event: "failed" });
    const first = next(events, { items: items(2), paging: { next: "https://api.mailgun.net/v3/a.com/events/TOK1" } })!;
    const second = apply(events, first);
    expect(second).toEqual(get("/v3/a.com/events/TOK1"));
    const third = next(second, { items: items(2), paging: { next: "https://api.mailgun.net/v3/a.com/events/TOK2" } })!;
    expect(apply(events, third)).toEqual(get("/v3/a.com/events/TOK2"));
  });

  it("MG-4.2 reads relative links, capitalised links and template versions", () => {
    expect(next(get("/v1/dkim/keys"), { items: items(1), paging: { next: "/v1/dkim/keys?page=T" } })).toBe("link:/v1/dkim/keys?page=T");
    const pools = "/v1/dynamic_pools/domains";
    expect(next(get(pools), { items: items(1), paging: { Next: `https://api.mailgun.net${pools}?page=T` } })).toBe(`link:${pools}?page=T`);
    const versions = "/v4/templates/t1/versions";
    expect(next(get(versions), { template: { versions: items(1) }, paging: { next: `${versions}?p=v1` } })).toBe(`link:${versions}?p=v1`);
  });

  it("MG-4.3 matches an address whether or not it is encoded", () => {
    const members = get("/v3/lists/dev%40a.com/members/pages");
    expect(next(members, { items: items(1), paging: { next: "https://api.mailgun.net/v3/lists/dev@a.com/members/pages?page=next" } })).toBe(
      "link:/v3/lists/dev@a.com/members/pages?page=next",
    );
  });

  it("MG-4.3 drops a link to another endpoint, in the response and in the cursor", () => {
    expect(next(bounces, { items: items(2), paging: { next: "https://api.mailgun.net/v1/keys" } })).toBeUndefined();
    for (const bad of ["/v1/keys", "/v3/b.com/bounces", "/v3/a.com/bounces/x", "/v3/a.com/bounces/../unsubscribes", "next", "/%E0%A4%A"]) {
      expect(apply(bounces, `link:${bad}`), bad).toEqual(bounces);
    }
    expect(apply(get("/v3/a.com/events"), "link:/v3/a.com/events/T/more")).toEqual(get("/v3/a.com/events"));
  });

  it("MG-4.3 never takes the host from a link", () => {
    expect(apply(bounces, "link:https://evil.example/v3/a.com/bounces?page=next").path).toBe("/v3/a.com/bounces");
  });
});

describe("Mailgun skip paging", () => {
  it("MG-4.2 moves by the limit until the total", () => {
    const first = get("/v4/domains", { limit: "2" });
    expect(next(first, { total_count: 5, items: items(2) })).toBe("skip:2");
    const second = apply(first, "skip:2");
    expect(second.query).toEqual({ limit: "2", skip: "2" });
    expect(next(second, { total_count: 5, items: items(2) })).toBe("skip:4");
    expect(next(second, { total_count: 4, items: items(2) })).toBeUndefined();
  });

  it("MG-4.2 stops on a short page, and reads lists under other names", () => {
    expect(next(get("/v5/users", { limit: "2" }), { users: items(1), total: 9 })).toBeUndefined();
    expect(next(get("/v5/users", { limit: "2" }), { users: items(2), total: 9 })).toBe("skip:2");
  });

  it("MG-4.2 pages POST queries through the body", () => {
    const tags = post("/v1/analytics/tags", { tag: "a", pagination: { limit: 2, sort: "lastseen:desc" } });
    const cursor = next(tags, { items: items(2), pagination: { skip: 0, limit: 2, total: 0 } });
    expect(cursor).toBe("skip:2");
    expect(apply(tags, cursor!).body).toEqual({ tag: "a", pagination: { limit: 2, sort: "lastseen:desc", skip: 2 } });
  });

  it("ignores a malformed offset or an unknown cursor", () => {
    const req = get("/v4/domains", { limit: "2" });
    for (const bad of ["skip:-1", "skip:x", "token:t", "junk"]) expect(apply(req, bad), bad).toEqual(req);
  });
});

describe("Mailgun token paging", () => {
  const logs = post("/v1/analytics/logs", { duration: "1d", pagination: { limit: 2 } });

  it("MG-4.2 sends pagination.next back as pagination.token", () => {
    const cursor = next(logs, { items: items(2), pagination: { next: "abc:def", total: 9 } });
    expect(cursor).toBe("token:abc:def");
    expect(apply(logs, cursor!).body).toEqual({ duration: "1d", pagination: { limit: 2, token: "abc:def" } });
  });

  it("MG-4.2 stops without a token or items", () => {
    expect(next(logs, { items: items(2), pagination: { next: "" } })).toBeUndefined();
    expect(next(logs, { items: [], pagination: { next: "abc" } })).toBeUndefined();
  });
});
