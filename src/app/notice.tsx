"use client";

import { useSearchParams } from "next/navigation";
import { Alert, AlertDescription } from "@/components/ui/alert";

const NOTICES: Record<string, string> = {
  expired: "Your session ended after 30 minutes without activity. Connect again to continue.",
};

/** Shows why the user was sent back here, e.g. an expired session (CORE-3.3). */
export function Notice() {
  const notice = NOTICES[useSearchParams().get("notice") ?? ""];
  if (!notice) return null;
  return (
    <Alert role="status">
      <AlertDescription>{notice}</AlertDescription>
    </Alert>
  );
}
