import { serverDeps } from "@/server/deps";
import { endSession, getSessionStatus, startSession } from "@/server/handlers/session";

export function GET(request: Request) {
  return getSessionStatus(request, serverDeps);
}

export function POST(request: Request) {
  return startSession(request, serverDeps);
}

export function DELETE(request: Request) {
  return endSession(request, serverDeps);
}
