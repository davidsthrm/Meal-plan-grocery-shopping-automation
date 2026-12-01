import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { normalizeName } from "@/domain/catalog";
import { UNITS } from "@/domain/units";
import { requireHousehold } from "@/server/auth";
import { waitingBooks } from "@/domain/import/review-order";
import { loadIngredientNames } from "@/server/catalog";
import { loadWaiting, reviewOrder } from "@/server/import/review-queue";
import { loadReview } from "@/server/import/review";
import { createSessionClient } from "@/server/supabase/server";
import { ReviewForm } from "./review-form";
import { ReviewOrderChoice } from "./review-order-choice";
import { TabletOnly } from "@/components/tablet-only";
import { onTablet } from "@/server/tablet";

export const metadata: Metadata = { title: "Rezept prüfen" };

export default async function ReviewPage(props: PageProps<"/import/pruefen/[jobId]">) {
  if (!(await onTablet())) return <TabletOnly title="Rezept prüfen" />;
  const { jobId } = await props.params;
  const household = await requireHousehold();
  const db = await createSessionClient();
  const order = await reviewOrder();
  const [review, ingredients, waiting] = await Promise.all([
    loadReview(db, household, jobId),
    loadIngredientNames(db, household),
    loadWaiting(db, order),
  ]);
  if (!review) notFound();
  const catalog = ingredients;

  return (
    <ReviewForm
      // A new recipe gets a fresh form: nothing typed for the last one may carry over.
      key={review.jobId}
      review={review}
      waiting={waiting.length}
      orderChoice={<ReviewOrderChoice order={order} books={waitingBooks(waiting)} />}
      ingredientNames={catalog.map((ingredient) => ingredient.name)}
      knownNames={catalog.flatMap((ingredient) =>
        [ingredient.name, ...ingredient.synonyms].map(normalizeName),
      )}
      units={[...UNITS]}
    />
  );
}
