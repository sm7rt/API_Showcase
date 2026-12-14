/** Everything under /[provider] needs a session for that provider (CORE-2.6). */
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppHeader } from "@/components/app-header";
import { SessionGate } from "@/components/session-context";
import { getProvider } from "@/providers";
import { summarizeProvider } from "@/server/handlers/providers";

export default function ProviderLayout({ params, children }: LayoutProps<"/[provider]">) {
  return (
    <Suspense fallback={<p className="p-8 text-muted-foreground">Loading…</p>}>
      {params.then(({ provider: id }) => {
        const provider = getProvider(id);
        if (!provider) notFound();
        return (
          <SessionGate provider={summarizeProvider(provider)}>
            <AppHeader />
            <div className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">{children}</div>
          </SessionGate>
        );
      })}
    </Suspense>
  );
}
