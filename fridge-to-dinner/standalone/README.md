# Fridge to Dinner: standalone version

Runs the prototype outside Claude, on your own computer or a server. Use it to test with people who don't use Claude.

It uses the same page (`../index.html`) with no changes. A small Node server stands in for the parts Claude normally provides:

| Inside Claude | Standalone |
|---|---|
| Photo reading, picks and Kitchen SOS run on the viewer's Claude account | They run on **your** Anthropic API key, through the server. The key never reaches the browser. |
| Shopping list and recent dinners shared through Claude | Shared through the server and saved in `data.json`. Everyone using the same server sees the same lists (refreshed every 3 seconds). |

## Run it

You need Node 20 or newer and an Anthropic API key (from https://platform.claude.com).

```bash
cd fridge-to-dinner/standalone
npm install
export ANTHROPIC_API_KEY=sk-ant-...      # your key
export ACCESS_CODE=pick-a-secret-word    # recommended, see below
npm start
```

Open the address it prints, for example `http://localhost:3000/?code=pick-a-secret-word`.

## Testing with a peer

- **Same Wi-Fi:** give your peer `http://<your computer's IP>:3000/?code=<your code>`.
- **Anywhere:** deploy this folder and its parent `index.html` to any Node host (Render, Railway, Fly.io and similar). Set `ANTHROPIC_API_KEY` and `ACCESS_CODE` in the host's settings, and use a persistent disk if you want the lists to survive restarts (`DATA_FILE`).
- A phone camera opens straight from the "Take a fridge photo" button.

**Every photo, pick and SOS question your peer makes is billed to your API key.** Set `ACCESS_CODE` so only people with the link that includes the code can use it. They open it once and stay signed in on that browser for 30 days.

## Settings

| Variable | Default | What it does |
|---|---|---|
| `ANTHROPIC_API_KEY` | (required) | Your Anthropic API key. |
| `ACCESS_CODE` | none | If set, the app only works through `/?code=<code>`. |
| `CLAUDE_MODEL` | `claude-opus-5-5` | The Claude model to use. |
| `PORT` | `3000` | Port to listen on. |
| `HOST` | `0.0.0.0` | Address to listen on. Use `127.0.0.1` to allow only this computer. |
| `DATA_FILE` | `./data.json` | Where the shared shopping list and recent dinners are saved. Delete it to start fresh. |

When the model supports it, the server turns on Anthropic's server-side refusal fallbacks (`fallbacks: "default"`). If Claude declines a request, the API retries it on a fallback model instead of failing.

## Files

- `server.js`: serves the page, calls Claude, and stores the shared lists.
- `claude-shim.js`: gives the page the same `window.claude` interface it has inside Claude, backed by `server.js`. It also shrinks phone photos to 1568px before sending them.
