import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { requireHousehold } from "@/server/auth";
import { loadCatalogIndex, loadIngredientNames, must } from "@/server/catalog";
import { loadOpenProposals, settleKnownProposals } from "@/server/import/proposals";
import { createSessionClient } from "@/server/supabase/server";
import { ProposalList } from "./proposal-list";
import { TabletOnly } from "@/components/tablet-only";
import { onTablet } from "@/server/tablet";

export const metadata: Metadata = { title: "Neue Zutaten" };

export default async function ProposalsPage() {
  if (!(await onTablet())) return <TabletOnly title="Neue Zutaten" />;
  const household = await requireHousehold();
  const db = await createSessionClient();
  // What the catalog can answer by itself by now is closed before anything is shown.
  await settleKnownProposals(db, await loadCatalogIndex(db, household));
  const [proposals, ingredients, aisles] = await Promise.all([
    loadOpenProposals(db),
    loadIngredientNames(db, household),
    db.from("aisle_group").select("id, name").order("sort_order"),
  ]);

  return (
    <div className="mx-auto max-w-3xl">
      <BackLink href="/import">Import</BackLink>
      <h1 className="mt-2 text-2xl font-semibold">Neue Zutaten</h1>
      {proposals.length === 0 ? (
        <p className="mt-2 text-muted">
          Keine offenen Vorschläge. Der Katalog kennt alle Zutaten deiner Rezepte.
        </p>
      ) : (
        <>
          <p className="mt-1 text-muted">
            Jede Zeile hat schon einen Vorschlag. Die Rezepte sind schon übernommen.
          </p>
          <ProposalList
            // After saving, the remaining proposals start from their own suggestions again.
            key={proposals.map((proposal) => proposal.id).join()}
            proposals={proposals}
            ingredients={ingredients}
            aisleGroups={must(aisles, "load aisle groups")}
          />
        </>
      )}
    </div>
  );
}
