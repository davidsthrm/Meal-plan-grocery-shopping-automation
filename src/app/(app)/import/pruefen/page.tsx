import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { loadWaiting, reviewOrder } from "@/server/import/review-queue";
import { createSessionClient } from "@/server/supabase/server";
import { TabletOnly } from "@/components/tablet-only";
import { onTablet } from "@/server/tablet";

export const metadata: Metadata = { title: "Prüfen" };

/**
 * The review queue: goes straight to the first recipe that waits, in the order this device
 * chose ("Reihenfolge" on a recipe being checked), if there is one.
 */
export default async function ReviewQueuePage() {
  if (!(await onTablet())) return <TabletOnly title="Prüfen" />;
  const db = await createSessionClient();
  const [first] = await loadWaiting(db, await reviewOrder());
  if (first) redirect(`/import/pruefen/${first.id}`);

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold">Alles geprüft</h1>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href="/import/pruefen/angaben" className="btn">
          Angaben der Bibliothek prüfen
        </Link>
        <Link href="/import/pruefen/doppelt" className="btn">
          Doppelte Rezepte
        </Link>
        <Link href="/import" className="btn">
          Zurück zum Import
        </Link>
      </div>
    </div>
  );
}
