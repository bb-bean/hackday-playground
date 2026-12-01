// Builds artifact/fridge-to-dinner.html: the claude.ai version of the app,
// with the recipe index, household and allergy check inlined from the repo.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
// JSON inside a <script>: escape "<" so no value can close the tag.
const inline = (p) => JSON.stringify(JSON.parse(read(p))).replace(/</g, "\\u003c");

const allergens = read("allergens.js").replace(/^export /m, "");
const out = read("artifact/template.html")
  .replace("/*__HOUSEHOLD__*/null", () => inline("data/household.json"))
  .replace("/*__LIBRARY__*/null", () => inline("data/recipes.json"))
  .replace("/*__ALLERGENS__*/", () => allergens);

fs.writeFileSync(path.join(root, "artifact/fridge-to-dinner.html"), out);
console.log("Wrote artifact/fridge-to-dinner.html");
