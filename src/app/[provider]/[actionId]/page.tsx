/** CORE-5, CORE-6: run one action. */
import { Suspense } from "react";
import { ActionRunner } from "@/components/action-runner";

export default function ActionPage({ params }: PageProps<"/[provider]/[actionId]">) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
      {params.then(({ actionId }) => (
        <ActionRunner actionId={decodeURIComponent(actionId)} />
      ))}
    </Suspense>
  );
}
