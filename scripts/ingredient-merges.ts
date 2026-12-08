/**
 * Groups of the household's catalog that may be one product under several names, for
 * `npm run library:merge-ingredients`. The first name is kept, the others are merged into
 * it. Found by reading the catalog of 7 December 2026 (1366 ingredients) by hand: spelling
 * alone finds only a few of them (`spellingCandidates`).
 *
 * - "spelling": the same name written differently, or with a word that says nothing more.
 * - "or": a recipe's "A oder B" that became an ingredient of its own; A is what is bought.
 * - "same": one product under two names.
 * - "part": a part of what is bought whole (leaves, slices); its amounts need a look.
 * - "ask": close, but maybe two products: only the household can say.
 *
 * Left out after a look at their recipes, because they are two products: fresh Jalapeños and
 * Jalapeño-Ringe from the jar, Sardinen and Ölsardinen in tins, a whole Hähnchen and
 * Hähnchenfleisch, fresh Mango and Mangospalten from the tin.
 */
export type MergeKind = "spelling" | "or" | "same" | "part" | "ask";

export interface MergeGroup {
  keep: string;
  merge: string[];
  kind: MergeKind;
  /**
   * Whether the kept ingredient is in the Vorrat afterwards, where the household said so.
   * Otherwise as the one the most recipes use (`mergedPantry`).
   */
  pantry?: boolean;
}

export const MERGE_GROUPS: MergeGroup[] = [
  // Spelling
  { kind: "spelling", keep: "Butternusskürbis", merge: ["Butternut-Kürbis"] },
  { kind: "spelling", keep: "Sambal Oelek", merge: ["Samabal Oelek"] },
  { kind: "spelling", keep: "Miracle Whip", merge: ["Miracel-Whip"] },
  { kind: "spelling", keep: "Graved Lachs", merge: ["Graved Lax"] },
  { kind: "spelling", keep: "Zigeunersoße", merge: ["Zigeuner-Sauce"] },
  { kind: "spelling", keep: "Zwiebelröhrle", merge: ["Zwiebelröhrchen"] },
  { kind: "spelling", keep: "Thunfischfilet", merge: ["Tunfischfilet"] },
  { kind: "spelling", keep: "Pecorino", merge: ["Pecorino-Käse"] },
  { kind: "spelling", keep: "Grissini", merge: ["ungewürzte Grisini"] },
  { kind: "spelling", keep: "Tahini", merge: ["weißes Tahin"] },
  { kind: "spelling", keep: "Marsala", merge: ["Marsalawein"] },
  { kind: "spelling", keep: "Ciabatta", merge: ["Ciabatta-Brot"] },
  { kind: "spelling", keep: "Grünkern", merge: ["Grünkerngetreide"] },
  { kind: "spelling", keep: "Graupen", merge: ["Perlgraupen"] },
  { kind: "spelling", keep: "Croissant-Teig", merge: ["Croissants-Teigstücke"] },
  { kind: "spelling", keep: "Tacoschalen", merge: ["Taco-Shells"] },
  { kind: "spelling", keep: "Salsicce", merge: ["Salsiccia-Würste"] },
  { kind: "spelling", keep: "Schokoraspel", merge: ["Raspelschokolade"] },
  { kind: "spelling", keep: "Quitten", merge: ["große Quitten"] },
  { kind: "spelling", keep: "Trüffel", merge: ["Trüffelknolle"] },
  { kind: "spelling", keep: "veganer Frischkäse", merge: ["vegane Frischkäse-Alternative"] },
  { kind: "spelling", keep: "Asia-Salat", merge: ["Asia-Salat-Mischung"] },
  { kind: "spelling", keep: "gemischte Tomaten", merge: ["gemischte bunte Tomaten"] },
  { kind: "spelling", keep: "Rotwein", merge: ["trockener Rotwein"] },
  { kind: "spelling", keep: "Sherry", merge: ["trockener Sherry"] },
  { kind: "spelling", keep: "Fischstäbchen", merge: ["TK-Fischstäbchen"] },
  { kind: "spelling", keep: "Beeren (TK)", merge: ["TK-Beeren-Cocktail"] },
  { kind: "spelling", keep: "Beeren", merge: ["gemischte Beeren"] },
  { kind: "spelling", keep: "TK-Bohnen", merge: ["grüne TK-Bohnen"] },
  { kind: "spelling", keep: "TK-Meeresfrüchte", merge: ["TK-»Frutti di mare«"] },
  { kind: "spelling", keep: "Tintenfischringe", merge: ["TK-Tintenfischringe"] },
  {
    kind: "spelling",
    keep: "Tintenfischringe in Backteig",
    merge: ["TK-Tintenfischringe in Backteig"],
  },
  {
    kind: "spelling",
    keep: "Oliven mit Paprikafüllung",
    merge: ["grüne Oliven mit Paprikafüllung"],
  },
  { kind: "spelling", keep: "Sardellenfilets", merge: ["Sardellenfilets in Öl"] },
  { kind: "spelling", keep: "Rehkeule", merge: ["Rehkeule mit Knochen"] },
  { kind: "spelling", keep: "Wildschweinfleisch", merge: ["ausgelöstes Wildschweinfleisch"] },
  { kind: "spelling", keep: "Fenchelsalami", merge: ["Mailänder Fenchelsalami"] },
  { kind: "spelling", keep: "Lammhackfleisch", merge: ["Hackfleisch vom Lamm"] },
  { kind: "spelling", keep: "Hackfleisch", merge: ["gemischtes Hack"] },
  { kind: "spelling", keep: "Hefe", merge: ["Frischhefe"] },
  { kind: "spelling", keep: "braune Linsen", merge: ["braune Tellerlinsen"] },
  { kind: "spelling", keep: "Fenchelknolle", merge: ["Fenchel"] },
  {
    kind: "spelling",
    keep: "backstarkes Mehl",
    merge: ["backstarkes Mehl (Type 550)", "Mehl (550er)"],
  },
  { kind: "spelling", keep: "Mehl", merge: ["Weizenmehl Type 405"] },
  // "A oder B": A is bought
  { kind: "or", keep: "Weißweinessig", merge: ["Weiß- oder Rotweinessig"] },
  { kind: "or", keep: "Honigmelone", merge: ["Honig- oder Charentais-Melone"] },
  { kind: "or", keep: "Mairüben", merge: ["Mai- oder Teltower Rübchen"] },
  { kind: "or", keep: "Eiertomaten", merge: ["Eier- oder Baumtomaten"] },
  { kind: "or", keep: "Baguette", merge: ["Baguette oder Ciabatta"] },
  { kind: "or", keep: "grüne Bohnen", merge: ["grüne oder breite Bohnen"] },
  { kind: "or", keep: "Schalotten", merge: ["Schalotten oder kleine Zwiebeln"] },
  { kind: "or", keep: "Schmorgurken", merge: ["Schmor- oder Salatgurken"] },
  { kind: "or", keep: "Endiviensalat", merge: ["Endivien- oder Friséesalat"] },
  { kind: "or", keep: "Kalbsfond", merge: ["Kalbs- oder Gemüsefond"] },
  { kind: "or", keep: "Seelachsfilet", merge: ["Seelachs oder Kabeljau"] },
  { kind: "or", keep: "Pekannüsse", merge: ["Pekan- oder Walnusskerne"] },
  { kind: "or", keep: "Kerbel", merge: ["Kerbel- oder Petersilienblättchen"] },
  { kind: "or", keep: "gemischte Sprossen", merge: ["Erbsen- oder andere Sprossen"] },
  { kind: "or", keep: "Sesam", merge: ["Sesam oder feingehackte Nüsse"] },
  // One product, two names
  { kind: "same", keep: "Physalis", merge: ["Kapstachelbeeren"] },
  { kind: "same", keep: "Edamame", merge: ["junge grüne Sojabohnenschoten"] },
  { kind: "same", keep: "Haferdrink", merge: ["Hafermilch"] },
  { kind: "same", keep: "Brät", merge: ["Bratwurstmasse"] },
  { kind: "same", keep: "rosenscharfes Paprikapulver", merge: ["Rosenpaprika"] },
  { kind: "same", keep: "rosa Pfefferkörner", merge: ["rote Pfefferkörner"] },
  { kind: "same", keep: "Suppenfleisch vom Rind", merge: ["Siedfleisch"] },
  { kind: "same", keep: "Schweinefilet", merge: ["Schweinelende"] },
  { kind: "same", keep: "Lammkeule", merge: ["Lammschlegel"] },
  { kind: "same", keep: "Suppengrün", merge: ["Suppengemüse"] },
  { kind: "same", keep: "Sauerkirschen", merge: ["Schattenmorellen"] },
  { kind: "same", keep: "Kritharaki", merge: ["griechische Reisnudeln"] },
  { kind: "same", keep: "Backobst", merge: ["Dörrobst"] },
  // A part of what is bought whole
  {
    kind: "part",
    keep: "Bio-Zitronenschale",
    merge: ["Schale einer Bio-Zitrone", "Schale von 1 Zitrone", "Schalenabrieb einer Zitrone"],
  },
  { kind: "part", keep: "Kerbel", merge: ["Kerbelblättchen", "Kerbelspitzen"] },
  { kind: "part", keep: "Salbei", merge: ["Salbeiblättchen"] },
  { kind: "part", keep: "Wirsing", merge: ["Wirsingblätter"] },
  { kind: "part", keep: "Chinakohl", merge: ["Chinakohlblätter"] },
  { kind: "part", keep: "Eisbergsalat", merge: ["Eisbergsalatblätter"] },
  { kind: "part", keep: "Chicorée", merge: ["Chicoréeblätter"] },
  { kind: "part", keep: "Schwarzwälder Schinken", merge: ["Schwarzwälder Schinkenscheiben"] },
  { kind: "part", keep: "Krustenbrot", merge: ["Krustenbrotscheiben"] },
  { kind: "part", keep: "Orangen", merge: ["Orangenscheiben", "Orangenfilets"] },
  // Close: the household decides
  { kind: "ask", keep: "Kondensmilch", merge: ["Dosenmilch"] },
  { kind: "ask", keep: "Sahne", merge: ["H-Sahne"] },
  { kind: "ask", keep: "Vanillezucker", merge: ["Bourbon-Vanillezucker"] },
  { kind: "ask", keep: "Honig", merge: ["Blütenhonig"] },
  { kind: "ask", keep: "Paprikapulver", merge: ["edelsüßes Paprikapulver"] },
  { kind: "ask", keep: "Gemüsebrühe", merge: ["Instant-Gemüsebrühe", "gekörnte Brühe"] },
  { kind: "ask", keep: "Couscous", merge: ["Instant-Couscous"] },
  { kind: "ask", keep: "Kurzzeitreis", merge: ["8-Minuten-Reis"] },
  { kind: "ask", keep: "Express Basmati-Reis", merge: ["2-Minuten-Reis"] },
  { kind: "ask", keep: "Kokosraspel", merge: ["Kokosflocken"] },
  { kind: "ask", keep: "Frittieröl", merge: ["Fritierfett", "Ausbackfett"] },
  { kind: "ask", keep: "Kabeljaufilet", merge: ["Kabeljau"] },
  {
    kind: "ask",
    keep: "Fischfilet",
    merge: ["festfleischiges Fischfilet", "weißfleischiges Fischfilet"],
  },
  { kind: "ask", keep: "Amarettini", merge: ["Amaretti"] },
  { kind: "ask", keep: "Pflaumen", merge: ["Zwetschgen"] },
  { kind: "ask", keep: "Kreuzkümmel", merge: ["Kreuzkümmelpulver"] },
  { kind: "ask", keep: "Mini-Romana", merge: ["Römersalatherzen"] },
  { kind: "ask", keep: "Schmelzkäse", merge: ["Sahne-Schmelzkäse", "Schmelzkäsecreme"] },
  { kind: "ask", keep: "Johannisbeeren", merge: ["rote Johannisbeeren"] },
  { kind: "ask", keep: "Kartoffelknödelteig", merge: ["Kartoffelteig"] },
  { kind: "ask", keep: "Zwiebelsuppe", merge: ["Maggi Zwiebelsuppe"] },
  { kind: "ask", keep: "Weizen-Vollkornmehl", merge: ["Vollkornmehl"] },
  { kind: "ask", keep: "Kräuter", merge: ["gemischte Kräuter", "Gartenkräuter"] },
  { kind: "ask", keep: "gemischte Pilze", merge: ["Waldpilze"] },
  { kind: "ask", keep: "Milchreis", merge: ["Rundkornreis"] },
  { kind: "ask", keep: "junge Möhren", merge: ["Babymöhren"] },
  {
    kind: "ask",
    keep: "kleine festkochende Kartoffeln",
    merge: ["kleine Kartoffeln", "Baby-Kartoffeln"],
  },
  { kind: "ask", keep: "Fleischtomate", merge: ["große Tomaten"] },
  { kind: "ask", keep: "kleine Tomaten", merge: ["rote Kirschtomaten"] },
  { kind: "ask", keep: "Kritharaki", merge: ["Pasta Risone"] },
  { kind: "ask", keep: "Mandelsplitter", merge: ["gestiftelte Mandeln"] },
  { kind: "ask", keep: "brauner Zucker", merge: ["Rohrzucker"] },
  { kind: "ask", keep: "Brotreste", merge: ["getrocknete Brotreste"] },
  { kind: "ask", keep: "Rinderfilet", merge: ["Rinderlende"] },
  { kind: "ask", keep: "Grillpaprika", merge: ["geröstete rote Paprikaschoten"] },
  { kind: "ask", keep: "Fischfond", merge: ["Fischsud"] },
];
