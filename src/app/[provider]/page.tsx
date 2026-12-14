/** CORE-4: the action catalog. */
import { Suspense } from "react";
import { ActionCatalog } from "@/components/action-catalog";

export default function CatalogPage() {
  return (
    <Suspense>
      <ActionCatalog />
    </Suspense>
  );
}
