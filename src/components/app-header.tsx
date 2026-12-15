"use client";

/** CORE-2.6, 2.7: provider, environment, masked identity, history (CORE-6.7) and Disconnect. */
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { EnvironmentBadge } from "./badges";
import { HistoryDrawer } from "./history-drawer";
import { useSession } from "./session-context";

export function AppHeader() {
  const { provider, info, production, disconnect } = useSession();
  const [leaving, setLeaving] = useState(false);
  const environment = provider.environments.find((e) => e.id === info.environment)?.label ?? info.environment;

  return (
    <header className="border-b">
      {production && (
        <div className="bg-red-600 px-6 py-1 text-center text-sm font-medium text-white" role="status">
          You are connected to a LIVE environment. Actions affect real accounts and money.
        </div>
      )}
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-6 py-3">
        <Link href={`/${provider.id}`} className="flex items-center gap-2 font-semibold">
          {/* eslint-disable-next-line @next/next/no-img-element -- small static SVG */}
          <img src={provider.logo} alt="" width={24} height={24} />
          {provider.name}
        </Link>
        <EnvironmentBadge label={environment} production={production} />
        <span className="font-mono text-sm text-muted-foreground" title="API key (masked)">
          {info.label}
        </span>
        {info.attributes.role && <span className="text-sm text-muted-foreground">{info.attributes.role}</span>}
        <div className="ml-auto">
          <HistoryDrawer />
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={leaving}
          onClick={async () => {
            setLeaving(true);
            await disconnect();
          }}
        >
          {leaving ? "Disconnecting…" : "Disconnect"}
        </Button>
      </div>
    </header>
  );
}
