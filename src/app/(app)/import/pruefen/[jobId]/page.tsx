import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { normalizeName } from "@/domain/catalog";
import { UNITS } from "@/domain/units";
import { requireHousehold } from "@/server/auth";
import { loadIngredientNames, must } from "@/server/catalog";
import { loadReview } from "@/server/import/review";
import { createSessionClient } from "@/server/supabase/server";
import { ReviewForm } from "./review-form";
import { TabletOnly } from "@/components/tablet-only";
import { onTablet } from "@/server/tablet";

export const metadata: Metadata = { title: "Rezept prüfen" };

export default async function ReviewPage(props: PageProps<"/import/pruefen/[jobId]">) {
  if (!(await onTablet())) return <TabletOnly title="Rezept prüfen" />;
  const { jobId } = await props.params;
  const household = await requireHousehold();
  const db = await createSessionClient();
  const [review, ingredients, waiting] = await Promise.all([
    loadReview(db, household, jobId),
    loadIngredientNames(db, household),
    db.from("import_job").select("id").eq("status", "needs_review").not("recipe_id", "is", null),
  ]);
  if (!review) notFound();
  const catalog = ingredients;

  return (
    <ReviewForm
      // A new recipe gets a fresh form: nothing typed for the last one may carry over.
      key={review.jobId}
      review={review}
      waiting={must(waiting, "load review queue").length}
      ingredientNames={catalog.map((ingredient) => ingredient.name)}
      knownNames={catalog.flatMap((ingredient) =>
        [ingredient.name, ...ingredient.synonyms].map(normalizeName),
      )}
      units={[...UNITS]}
    />
  );
}
