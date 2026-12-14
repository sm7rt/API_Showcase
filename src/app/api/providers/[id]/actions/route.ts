import { serverDeps } from "@/server/deps";
import { listActions } from "@/server/handlers/actions";

export async function GET(request: Request, ctx: RouteContext<"/api/providers/[id]/actions">) {
  const { id } = await ctx.params;
  return listActions(request, serverDeps, id);
}
