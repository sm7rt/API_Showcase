import { serverDeps } from "@/server/deps";
import { executeAction } from "@/server/handlers/execute";

export async function POST(request: Request, ctx: RouteContext<"/api/providers/[id]/actions/[actionId]/execute">) {
  const { id, actionId } = await ctx.params;
  return executeAction(request, serverDeps, id, actionId);
}
