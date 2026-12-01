import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { allergensIn } from "./allergens.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(here, p), "utf8"));

const household = readJson("data/household.json");
const library = readJson("data/recipes.json");
const booksById = Object.fromEntries(library.books.map((b) => [b.id, b]));

const MODEL = "claude-opus-5-5";
const client = new Anthropic();

// Shared request options: server-side fallback in case of a refusal.
const base = {
  model: MODEL,
  max_tokens: 16000,
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
};

// ---------- Allergy hard filter (code holds the line, not the model) ----------
const householdAllergies = [...new Set(household.members.flatMap((m) => m.allergies))];

function isSafe(recipe) {
  return !recipe.allergens.some((a) => householdAllergies.includes(a));
}

const safeRecipes = library.recipes.filter(isSafe);
const safeIds = new Set(safeRecipes.map((r) => r.id));

function withBook(recipe) {
  const book = booksById[recipe.book];
  return { ...recipe, book_title: book.title, writer: book.writer };
}

function checkRefusal(response) {
  if (response.stop_reason === "refusal") {
    const err = new Error("Claude declined this request.");
    err.status = 422;
    throw err;
  }
}

// ---------- Step 1: fridge photo -> ingredients ----------
const IngredientsSchema = z.object({
  ingredients: z.array(
    z.object({
      name: z.string().describe("Plain ingredient name, lowercase, e.g. 'spinach', 'chicken thighs'"),
      confidence: z.enum(["high", "low"]),
    })
  ),
});

async function readFridge(imageBase64, mediaType) {
  const response = await client.beta.messages.parse({
    ...base,
    output_config: { effort: "low", format: betaZodOutputFormat(IngredientsSchema) },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: imageBase64 } },
          {
            type: "text",
            text:
              "This is a photo of the inside of a home fridge. List the food ingredients you can see that " +
              "could be used to cook dinner. Use plain, generic names (\"cheddar\", \"spinach\", \"chicken thighs\"), " +
              "not brands. Skip drinks and condiments unless they are useful for cooking. " +
              "Mark an item 'low' confidence if it is partly hidden, in a tub or in packaging you can't read.",
          },
        ],
      },
    ],
  });
  checkRefusal(response);
  if (!response.parsed_output) throw new Error("Could not read the fridge photo.");
  return response.parsed_output.ingredients;
}

// ---------- Step 2: ingredients -> dinner pick ----------
const SwapSchema = z.object({
  from: z.string().describe("A key ingredient of the recipe, exactly as it appears in its key ingredients"),
  to: z.string().describe("What to use instead, e.g. 'firm tofu'"),
  have_it: z.boolean().describe("True if the replacement is in the fridge or store cupboard"),
  how: z.string().describe("One short line on how to adjust the method, e.g. 'Press the tofu dry and roast 10 minutes less'"),
});

const ChoiceFields = {
  recipe_id: z.string(),
  why: z.string(),
  have: z.array(z.string()).describe("Key ingredients the household already has (fridge or cupboard)"),
  missing: z.array(z.string()).describe("Key ingredients they would need to buy"),
  swaps: z.array(SwapSchema).describe("2 or 3 useful swaps for this recipe"),
};

const PickSchema = z.object({
  pick: z.object({
    ...ChoiceFields,
    why: z.string().describe("One short line, e.g. 'Uses the spinach before it turns, nut-free, ready in 25 minutes'"),
  }),
  alternatives: z.array(z.object(ChoiceFields)).describe("2 or 3 other good options, different in style from the pick"),
});

// Swaps are free text from Claude, so check each one against the household's allergies in code.
function safeSwaps(swaps = []) {
  return swaps.filter((s) => allergensIn(`${s.to} ${s.how}`, householdAllergies).length === 0).slice(0, 3);
}

function buildPickPrompt(ingredients) {
  const people = household.members
    .map((m) => {
      const bits = [];
      if (m.allergies.length) bits.push(`ALLERGIC to ${m.allergies.join(", ")}`);
      if (m.dislikes.length) bits.push(`dislikes ${m.dislikes.join(", ")}`);
      return `- ${m.name} (${m.role}${m.age ? `, ${m.age}` : ""})${bits.length ? ": " + bits.join("; ") : ""}`;
    })
    .join("\n");

  const index = safeRecipes
    .map((r) => {
      const b = booksById[r.book];
      return `${r.id} | ${r.title} | ${b.writer}, ${b.title}, p.${r.page} | ${r.time_mins} min | ${r.key_ingredients.join(", ")}`;
    })
    .join("\n");

  return `You choose tonight's dinner for a busy family who love cooking from their own cookbooks.

Who is eating:
${people}

Time available tonight: about ${household.usual_time_mins} minutes.

In the fridge right now:
${ingredients.map((i) => `- ${i}`).join("\n")}

Store cupboard (assume these are in stock):
${household.store_cupboard.join(", ")}

Recipes on their shelf (id | title | source | time | key ingredients):
${index}

Choose ONE confident pick and 2 or 3 alternatives, using only recipe ids from the list above.
Prefer, in order: no allergens (already filtered, but double-check for hidden ones), nothing anyone dislikes as a main ingredient,
uses fresh fridge items that will go off soonest, fewest missing ingredients, fits the time, a balanced plate of protein, veg and carbs.
Treat "chicken thighs" and "chicken breasts", or "pasta" and "spaghetti", as interchangeable when judging what they have.
The "why" line is shown to the cook: one short, specific, friendly sentence, no more than about 15 words.

For the pick and each alternative, also suggest 2 or 3 swaps the cook can tap. Good swaps:
- a different protein, including a vegetarian one (e.g. chicken thighs -> firm tofu, salmon -> chickpeas)
- something already in the fridge or cupboard in place of a missing ingredient
- a milder or more child-friendly option where it helps someone at the table
A swap must never introduce an allergen for anyone eating. Keep "how" to one practical line about what changes in the method or timing.`;
}

async function pickDinner(ingredients) {
  const response = await client.beta.messages.parse({
    ...base,
    output_config: { effort: "medium", format: betaZodOutputFormat(PickSchema) },
    messages: [{ role: "user", content: buildPickPrompt(ingredients) }],
  });
  checkRefusal(response);
  const out = response.parsed_output;
  if (!out) throw new Error("Could not choose a dinner.");

  // Safety check after generation: only recipes that passed the allergy filter may be shown.
  const candidates = [
    { ...out.pick, isPick: true },
    ...out.alternatives.map((a) => ({ ...a, isPick: false })),
  ].filter((c) => safeIds.has(c.recipe_id));

  if (candidates.length === 0) throw new Error("No safe recipe could be found for tonight.");

  const [first, ...rest] = candidates;
  const recipe = (id) => withBook(library.recipes.find((r) => r.id === id));

  return {
    pick: {
      ...recipe(first.recipe_id),
      why: first.why,
      have: first.have ?? [],
      missing: first.missing ?? [],
      swaps: safeSwaps(first.swaps),
    },
    alternatives: rest.slice(0, 3).map((a) => ({
      ...recipe(a.recipe_id),
      why: a.why,
      have: a.have ?? [],
      missing: a.missing ?? [],
      swaps: safeSwaps(a.swaps),
    })),
  };
}

// ---------- HTTP ----------
const app = express();
app.use(express.json({ limit: "15mb" }));
app.use(express.static(path.join(here, "public")));

app.get("/api/household", (_req, res) => {
  res.json({ ...household, allergies: householdAllergies });
});

app.post("/api/ingredients", async (req, res, next) => {
  try {
    const { image, mediaType } = req.body ?? {};
    if (!image || !["image/jpeg", "image/png", "image/webp"].includes(mediaType)) {
      return res.status(400).json({ error: "Send a JPEG, PNG or WebP image." });
    }
    res.json({ ingredients: await readFridge(image, mediaType) });
  } catch (err) {
    next(err);
  }
});

app.post("/api/pick", async (req, res, next) => {
  try {
    const ingredients = (req.body?.ingredients ?? [])
      .map((s) => String(s).trim())
      .filter(Boolean)
      .slice(0, 80);
    if (ingredients.length === 0) return res.status(400).json({ error: "Add at least one ingredient." });
    res.json(await pickDinner(ingredients));
  } catch (err) {
    next(err);
  }
});

app.use((err, _req, res, _next) => {
  console.error(err);
  let status = err.status ?? 500;
  let message = err.message ?? "Something went wrong.";
  if (err instanceof Anthropic.AuthenticationError) {
    status = 500;
    message = "The server's Anthropic API key is missing or invalid.";
  } else if (err instanceof Anthropic.RateLimitError) {
    status = 429;
    message = "Too many requests right now. Try again in a moment.";
  } else if (err instanceof Anthropic.APIError) {
    status = 502;
    message = "Claude couldn't be reached. Try again.";
  }
  res.status(status).json({ error: message });
});

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`Fridge to Dinner running on http://localhost:${port}`));
