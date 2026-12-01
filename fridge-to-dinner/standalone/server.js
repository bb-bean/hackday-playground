// Fridge to Dinner, standalone: serves the prototype outside Claude.
// - Calls Claude through the Anthropic API with your key (kept on the server, never sent to the browser).
// - Keeps the shared shopping list and recent dinners in a JSON file, so everyone using this server sees the same lists.
// The page itself (../index.html) is unchanged: claude-shim.js gives it the same window.claude interface it has inside Claude.

import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = path.join(here, "..", "index.html");
const SHIM = path.join(here, "claude-shim.js");
const DATA = process.env.DATA_FILE || path.join(here, "data.json");
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
const ACCESS_CODE = process.env.ACCESS_CODE || "";
const EFFORTS = new Set(["low", "medium", "high", "xhigh", "max"]);
// Models that accept server-side refusal fallbacks.
const FALLBACK_MODELS = new Set(["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]);

// Reads ANTHROPIC_API_KEY (or an `ant auth login` profile) from the environment.
const client = new Anthropic();

// ---------- shared storage ----------
let db = {};
try { db = JSON.parse(await fs.readFile(DATA, "utf8")); } catch { db = {}; }
let saving = Promise.resolve();
const save = () => {
  saving = saving.then(() => fs.writeFile(DATA, JSON.stringify(db, null, 1))).catch((e) => console.error("Couldn't save data:", e.message));
  return saving;
};
const COL_RE = /^[a-z][a-z0-9_-]{0,40}$/i;
const ID_RE = /^[\w.-]{1,200}$/;

// ---------- helpers ----------
function send(res, status, body, type = "application/json; charset=utf-8", headers = {}) {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store", ...headers });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
async function readJson(req, limit = 20 * 1024 * 1024) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw { status: 413, code: "too_large" };
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); }
  catch { throw { status: 400, code: "bad_json" }; }
}
const isPlainObject = (v) => v && typeof v === "object" && !Array.isArray(v);
// Claude is asked for JSON only; tolerate a code fence or a stray sentence around it.
function parseJson(text) {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
  throw new Error("no JSON");
}
const cookies = (req) => Object.fromEntries((req.headers.cookie || "").split(";").map((c) => c.trim().split("=")).filter((p) => p.length === 2));
const sameCode = (a) => a.length === ACCESS_CODE.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(ACCESS_CODE));

// ---------- Claude ----------
async function sample({ prompt, images, effort }) {
  if (typeof prompt !== "string" || !prompt.trim()) throw { status: 400, code: "bad_request" };
  const pics = (Array.isArray(images) ? images : []).slice(0, 4);
  for (const p of pics) {
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(p?.media_type) || typeof p?.data !== "string") throw { status: 400, code: "image_rejected" };
  }
  const content = [
    ...pics.map((p) => ({ type: "image", source: { type: "base64", media_type: p.media_type, data: p.data } })),
    { type: "text", text: prompt },
  ];
  const params = {
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: EFFORTS.has(effort) ? effort : "medium" },
    messages: [{ role: "user", content }],
  };
  try {
    const response = FALLBACK_MODELS.has(MODEL)
      ? await client.beta.messages.create({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
      : await client.messages.create(params);
    if (response.stop_reason === "refusal") throw { status: 422, code: "refused" };
    const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    if (!text.trim()) throw { status: 502, code: "empty_completion" };
    try { return parseJson(text); } catch { throw { status: 502, code: "invalid_json" }; }
  } catch (e) {
    if (e?.code && !(e instanceof Error)) throw e;
    if (e instanceof Anthropic.RateLimitError) throw { status: 429, code: "rate_limited" };
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      console.error("Anthropic API key problem:", e.message);
      throw { status: 503, code: "not_granted" };
    }
    if (e instanceof Anthropic.BadRequestError) {
      console.error("Bad request:", e.message);
      throw { status: 400, code: pics.length ? "image_rejected" : "api_error" };
    }
    if (e instanceof Anthropic.APIError) { console.error(`API error ${e.status}:`, e.message); throw { status: 502, code: "api_error" }; }
    console.error("Couldn't reach Claude:", e?.message ?? e);
    throw { status: 502, code: "api_error" };
  }
}

// ---------- server ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    // Optional access code, so people who find the address can't spend your API usage.
    if (ACCESS_CODE) {
      const given = url.searchParams.get("code");
      if (given !== null && sameCode(given)) {
        return send(res, 302, "", "text/plain", { location: "/", "set-cookie": `ftd_code=${encodeURIComponent(given)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000` });
      }
      if (!sameCode(decodeURIComponent(cookies(req).ftd_code || ""))) {
        return url.pathname.startsWith("/api/")
          ? send(res, 401, { code: "not_granted" })
          : send(res, 401, "<!doctype html><meta name=viewport content='width=device-width'><p style='font:18px system-ui;padding:24px'>Ask whoever shared this for the link with the access code.</p>", "text/html; charset=utf-8");
      }
    }

    if (req.method === "GET" && url.pathname === "/") {
      const page = await fs.readFile(PAGE, "utf8");
      return send(res, 200, page.replace("<body>", '<body><script src="/claude-shim.js"></script>'), "text/html; charset=utf-8");
    }
    if (req.method === "GET" && url.pathname === "/claude-shim.js") return send(res, 200, await fs.readFile(SHIM), "text/javascript; charset=utf-8");
    if (req.method === "GET" && url.pathname === "/healthz") return send(res, 200, { ok: true, model: MODEL });

    if (req.method === "POST" && url.pathname === "/api/sample") {
      return send(res, 200, { result: await sample(await readJson(req)) });
    }

    const m = url.pathname.match(/^\/api\/db\/([^/]+)(?:\/([^/]+))?$/);
    if (m) {
      const col = decodeURIComponent(m[1]), id = m[2] && decodeURIComponent(m[2]);
      if (!COL_RE.test(col) || (id !== undefined && !ID_RE.test(id))) return send(res, 400, { code: "bad_request" });
      const docs = (db[col] ??= {});
      if (req.method === "GET" && !id) return send(res, 200, { docs: Object.entries(docs).map(([k, data]) => ({ id: k, data })) });
      if (id && req.method === "PUT") {
        const body = await readJson(req, 64 * 1024);
        if (!isPlainObject(body)) return send(res, 400, { code: "bad_request" });
        docs[id] = body; await save(); return send(res, 200, { ok: true });
      }
      if (id && req.method === "PATCH") {
        const body = await readJson(req, 64 * 1024);
        if (!isPlainObject(body)) return send(res, 400, { code: "bad_request" });
        docs[id] = { ...(docs[id] || {}), ...body }; await save(); return send(res, 200, { ok: true });
      }
      if (id && req.method === "DELETE") { delete docs[id]; await save(); return send(res, 200, { ok: true }); }
    }
    send(res, 404, { code: "not_found" });
  } catch (e) {
    send(res, e?.status || 500, { code: e?.code || "server_error" });
    if (!e?.status) console.error(e);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Fridge to Dinner is running at http://localhost:${PORT}${ACCESS_CODE ? `/?code=${ACCESS_CODE}` : ""}`);
  console.log(`Model: ${MODEL}. Shared lists saved to ${DATA}.`);
});
