/** CORE-2: enter credentials for one provider. */
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CredentialForm } from "@/components/credential-form";
import { getProvider } from "@/providers";
import { summarizeProvider } from "@/server/handlers/providers";

export default function ConnectPage({ params }: PageProps<"/connect/[provider]">) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-6 py-16">
      <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">
        ← All platforms
      </Link>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        {params.then(({ provider: id }) => (
          <Connect id={id} />
        ))}
      </Suspense>
    </main>
  );
}

function Connect({ id }: { id: string }) {
  const provider = getProvider(id);
  if (!provider || !provider.available) notFound();
  const summary = summarizeProvider(provider);
  return (
    <>
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- small static SVG */}
        <img src={summary.logo} alt="" width={36} height={36} />
        <h1 className="text-2xl font-semibold tracking-tight">Connect to {summary.name}</h1>
      </div>
      <p className="text-sm text-muted-foreground">
        Your keys stay on this app&apos;s server, encrypted in a session cookie, and are never stored. The session ends
        after 30 minutes without activity or when you close the browser.
      </p>
      <CredentialForm provider={summary} />
    </>
  );
}
