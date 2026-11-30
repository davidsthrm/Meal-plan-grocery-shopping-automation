import Link from "next/link";

/**
 * A recipe's Stichworte as one line of words, "Alltagsküche · Pasta & Nudeln · Herbst", the
 * same on the recipe's page, in Entdecken, on the Rezept-Stapel and in the import's list
 * (`.tag-line`). A word with a way leads to the recipes with that tag.
 */
export function TagLine({
  tags,
  className = "",
}: {
  tags: { name: string; href?: string }[];
  className?: string;
}) {
  return (
    <ul aria-label="Stichworte" className={`tag-line ${className}`}>
      {tags.map((tag) => (
        <li key={tag.name}>{tag.href ? <Link href={tag.href}>{tag.name}</Link> : tag.name}</li>
      ))}
    </ul>
  );
}
