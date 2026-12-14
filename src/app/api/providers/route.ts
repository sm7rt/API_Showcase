import { serverDeps } from "@/server/deps";
import { listProviders } from "@/server/handlers/providers";

export function GET() {
  return listProviders(serverDeps);
}
