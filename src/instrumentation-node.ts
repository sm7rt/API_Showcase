import { EnvError, getEnv } from "./server/env";

/**
 * NFR-6: refuse to start without a valid SESSION_SECRET. Exit instead of serving 500s,
 * so a misconfigured deployment fails visibly at boot.
 */
export function checkEnvOrExit() {
  try {
    getEnv();
  } catch (error) {
    if (error instanceof EnvError) {
      process.stderr.write(`\n${error.message}\n\n`);
      process.exit(1);
    }
    throw error;
  }
}
