import { BackLink } from "@/components/back-link";

/**
 * What a phone gets in place of a page that belongs to the iPad and the laptop: its name and
 * one line saying where it is. Nothing of the page is loaded.
 */
export function TabletOnly({
  title,
  back = { href: "/rezepte", label: "Rezepte" },
}: {
  title: string;
  /** The way back: the recipes, or the week for a page that plans it. */
  back?: { href: string; label: string };
}) {
  return (
    <div className="mx-auto max-w-3xl">
      <BackLink href={back.href}>{back.label}</BackLink>
      <h1 className="title mt-2">{title}</h1>
      <p className="mt-3 text-muted">Das geht am iPad oder Laptop.</p>
    </div>
  );
}
