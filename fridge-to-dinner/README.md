# Fridge to Dinner

A hackday prototype: take a photo of your fridge, confirm what it found, and get tonight's dinner picked from the family's own cookbooks.

- **Live prototype:** https://claude.ai/artifact/H7Fr8svkNkzkohiQ6ZtGP2
- **Design options canvas:** https://claude.ai/artifact/X9HPSFT7beNqzE2GPA4qAV (chosen direction: C · Herb Garden)

Both links are private until shared from the page's Share menu.

## What's here

- `index.html`: the prototype source, as published to the Claude artifact.
- `design/`: the design canvas (four colour directions plus the Kitchen SOS screen).
- `standalone/`: a small Node server that runs the same page outside Claude, using your Anthropic API key. See `standalone/README.md`.

## Features

- Fridge photo → ingredient chips (unsure items dashed to confirm).
- Who's eating tonight (allergies and dislikes), time to cook, and a shopping choice: "No time to shop" or "Happy to pop to the shops".
- Recipe pick with swaps, "You have / You need", and a shared shopping list.
- Kitchen SOS: quick fixes like "no crème fraîche" or "buttermilk from yoghurt".
- Recent dinners with ratings, so picks avoid repeats and favour what the family loved.

Allergens are filtered in code before Claude sees the recipes, and Claude's answers are checked again before they're shown.

## Running it

The page uses the Claude artifact runtime (`window.claude`) for photo reading, picks and the shared storage, so on its own it only works when opened as a Claude artifact. To run it anywhere else, use `standalone/` (see `standalone/README.md`).

Demo data: the family is made up, and the recipe titles and page numbers are made up and not checked against the books.
