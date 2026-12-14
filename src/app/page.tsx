/** CORE-1: choose a platform. Built from the registry only. */
import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { providers } from "@/providers";
import { summarizeProvider } from "@/server/handlers/providers";
import { Notice } from "./notice";

export default function Home() {
  const list = providers.map(summarizeProvider);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-16">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">API Showcase</h1>
        <p className="text-muted-foreground">
          Connect a platform with your API keys, browse what they can do, and run actions.
        </p>
      </div>
      <Suspense>
        <Notice />
      </Suspense>
      <h2 className="text-lg font-medium">Choose a platform</h2>
      <ul className="grid gap-4 sm:grid-cols-2">
        {list.map((p) => {
          const card = (
            <Card className={p.available ? "transition-colors hover:border-foreground/30" : "opacity-60"}>
              <CardHeader>
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- small static SVG */}
                  <img src={p.logo} alt="" width={32} height={32} />
                  <CardTitle>{p.name}</CardTitle>
                  {!p.available && <Badge variant="secondary">Coming soon</Badge>}
                </div>
                <CardDescription>{p.description}</CardDescription>
              </CardHeader>
            </Card>
          );
          return (
            <li key={p.id}>
              {p.available ? (
                <Link href={`/connect/${p.id}`} className="block rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
                  {card}
                </Link>
              ) : (
                <div aria-disabled="true">{card}</div>
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
