# Fridge to Dinner

A hackday prototype. Take a photo of your fridge and it picks tonight's dinner from cookbooks you already own, with the book and page number.

## What it does

- **Tonight:** choose who's eating and how long you have (20, 40 or 60 minutes).
- **Fridge photo:** Claude lists the ingredients it can see. Tap a dotted item to confirm it, × to remove it, or type what you have instead.
- **Pick:** one recipe and 2–3 alternatives, with swaps you can tap.
- **Shopping list:** add what's missing in one tap. The list is shared with everyone who can open the page.
- **Memory:** mark what you cooked and rate it Loved it, Fine or Not again. Picks avoid anything from the last 10 days, favour what you loved, and never suggest a "Not again".

## Safety rules the page enforces itself (not left to the model)

- Recipes containing an allergen for anyone eating tonight are removed before Claude sees the list.
- Swaps that add an allergen are dropped.
- Dislikes are flagged on the card ("Heads up: Sam won't eat mushrooms").
- "You have" and "You need" are worked out by matching recipe ingredients against the fridge and store cupboard.

## Running it

`index.html` is a single file with no build step. Claude features (`window.claude.use("sample")` for photos and picks, `window.claude.use("db")` for the shared shopping list and dinner history) only work when the page is opened as a Claude artifact. Opened anywhere else, it loads but says it needs Claude, and the shopping list isn't saved.

Live version: https://claude.ai/artifact/H7Fr8svkNkzkohiQ6ZtGP2 (private unless shared).

## Demo data

The family is made up. Recipe titles and page numbers are made up and not checked against the real books.
