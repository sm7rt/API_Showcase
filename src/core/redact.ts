/**
 * Redaction of credential values (CORE-3.4). Runs on every provider response,
 * error and log field before it leaves the server.
 */
export const REDACTED = "••••";

/**
 * Builds a function that replaces every occurrence of each secret, and of its
 * URL-encoded form, in a string. Providers add other encoded forms themselves
 * (e.g. Base64 `user:pass`) through secretsOf().
 */
export function createRedactor(secrets: readonly string[]): (text: string) => string {
  const variants = new Set<string>();
  for (const secret of secrets) {
    if (!secret) continue;
    variants.add(secret);
    variants.add(encodeURIComponent(secret));
  }
  // Longest first, so a secret that contains another is replaced whole.
  const ordered = [...variants].sort((a, b) => b.length - a.length);
  if (ordered.length === 0) return (text) => text;
  return (text) => ordered.reduce((out, variant) => out.split(variant).join(REDACTED), text);
}

/**
 * Returns a deep copy of a JSON-like value with secrets replaced in every string,
 * object key included. The input is not modified. Errors become { name, message };
 * other non-plain objects become their redacted String() form, so nothing passes
 * through unchecked.
 */
export function redact<T>(value: T, secrets: readonly string[]): T {
  const redactText = createRedactor(secrets);
  const seen = new WeakMap<object, unknown>();

  const walk = (node: unknown): unknown => {
    if (typeof node === "string") return redactText(node);
    if (node === null || typeof node !== "object") return node;
    if (seen.has(node)) return seen.get(node);

    if (Array.isArray(node)) {
      const out: unknown[] = [];
      seen.set(node, out);
      for (const item of node) out.push(walk(item));
      return out;
    }
    if (node instanceof Error) {
      return { name: node.name, message: redactText(node.message) };
    }
    if (node instanceof Date) return node.toISOString();
    if (Object.getPrototypeOf(node) !== Object.prototype && Object.getPrototypeOf(node) !== null) {
      return redactText(String(node));
    }

    const out: Record<string, unknown> = {};
    seen.set(node, out);
    for (const [key, child] of Object.entries(node)) out[redactText(key)] = walk(child);
    return out;
  };

  return walk(value) as T;
}
