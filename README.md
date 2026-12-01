# Fridge to Dinner: hackday v1

Take a photo of your fridge and get tonight's dinner, picked from your own cookbooks.

This first version covers one flow: **fridge photo → ingredient list you can correct → one dinner pick plus alternatives, with the book, page and a "why this?" line.**

## Two ways to run it

### On claude.ai (no API key)

`artifact/fridge-to-dinner.html` is the same app as a claude.ai page. It calls Claude through the viewer's own Claude account, so it needs no API key, but each photo and pick uses some of that person's Claude usage. The first time, Claude asks the viewer to let the page use Claude and send it images.

Only this version has the **shopping list**: "Add to shopping list" on the recipe card adds whatever is still needed (after swaps), and you can add your own items, tick them off and clear ticked ones. The list is saved with the page, so it is still there next time and is shared with anyone the page is shared with as an editor or contributor.

After changing `data/`, `allergens.js` or `artifact/template.html`, rebuild it with `npm run build:artifact` and republish.

### Local server (needs an API key)


```bash
npm install
export ANTHROPIC_API_KEY=sk-ant-...   # your Claude API key
npm start                            # http://localhost:3000
```

Open it on a phone on the same network (`http://<your-laptop-ip>:3000`) to use the camera.

## How it works

| Step | Where | What happens |
|---|---|---|
| Photo | `public/app.js` | The photo is shrunk in the browser and sent to `/api/ingredients` |
| See | `server.js` `readFridge` | Claude (vision) returns ingredients as JSON, each marked high or low confidence |
| Correct | `public/app.js` | You remove misread items or add missing ones |
| Pick | `server.js` `pickDinner` | Claude chooses 1 pick and 2–3 alternatives from the recipe index, using the household profile, the store cupboard and tonight's time |
| Allergy check | `server.js` `isSafe` | Recipes containing a household allergen are removed **before** Claude sees the list, and any id Claude returns is checked against the safe list **after** |
| Swaps | `server.js` `safeSwaps`, `public/app.js` `applySwaps` | Claude suggests 2–3 swaps per recipe (e.g. chicken thighs → firm tofu) with one line on how the method changes. Any swap that mentions a household allergen is dropped in code (`allergens.js`). Tapping a swap updates what you have and what you need |

## Data (all sample data)

- `data/household.json`: a fixed family of four (one nut allergy, one person who won't eat mushrooms), a 60-minute weeknight and the store cupboard.
- `data/recipes.json`: about 30 recipes from 8 books (Rukmini Iyer's Roasting Tin books, Nigel Slater's *Real Fast Food*, *Nigella Express*, Jamie Oliver's *Cook Your Way to the Good Life* and *Ottolenghi SIMPLE*). **Titles and page numbers are made up for the demo** and have not been checked against the books. Each recipe lists its allergens, which drive the hard filter.

## Not built yet

Tablet cook mode, voice, feedback, cookbook spine and index-page scanning, and cupboard check-ins.
