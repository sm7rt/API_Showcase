/**
 * Runs once when a Next.js server instance starts, before it handles requests.
 * Node-only startup checks live in instrumentation-node.ts so the Edge build never sees them.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { checkEnvOrExit } = await import("./instrumentation-node");
    checkEnvOrExit();
  }
}
