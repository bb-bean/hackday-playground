// Keyword check for allergens in free-text ingredient names (used on swaps,
// which Claude writes and which aren't in the tagged recipe index).
// Deliberately cautious: a false alarm hides a swap, a miss could hurt someone.

const KEYWORDS = {
  nuts: [
    "nut", "almond", "cashew", "peanut", "pistachio", "hazelnut", "walnut", "pecan",
    "macadamia", "brazil", "pesto", "satay", "praline", "marzipan", "frangipane",
    "gianduja", "nougat", "dukkah", "romesco",
  ],
  dairy: ["milk", "cheese", "butter", "cream", "yoghurt", "yogurt", "ghee", "feta", "halloumi", "mozzarella", "parmesan", "ricotta", "paneer", "crème", "creme"],
  gluten: ["wheat", "flour", "bread", "pasta", "spaghetti", "linguine", "noodle", "couscous", "barley", "rye", "gnocchi", "tortilla", "breadcrumb", "panko", "seitan"],
  eggs: ["egg", "mayonnaise", "mayo", "aioli"],
  fish: ["fish", "salmon", "cod", "tuna", "haddock", "mackerel", "anchovy", "anchovies", "sardine", "trout", "worcestershire"],
  shellfish: ["prawn", "shrimp", "crab", "lobster", "mussel", "clam", "scallop", "squid", "oyster"],
  soy: ["soy", "soya", "tofu", "tempeh", "edamame", "miso"],
  sesame: ["sesame", "tahini", "za'atar", "zaatar", "halva"],
  mustard: ["mustard"],
};

// Words that contain an allergen keyword but are not that allergen.
const NOT_ALLERGENS = ["nutmeg", "butternut", "coconut", "water chestnut", "chestnut mushroom", "cream of tartar", "peanut-free", "nut-free", "dairy-free", "gluten-free", "egg-free", "buttermilk substitute"];

export function allergensIn(text, allergies) {
  let t = ` ${String(text).toLowerCase()} `;
  for (const safe of NOT_ALLERGENS) t = t.split(safe).join(" ");
  return allergies.filter((a) => (KEYWORDS[a] ?? [a]).some((k) => t.includes(k)));
}
