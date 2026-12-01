const $ = (id) => document.getElementById(id);

const state = { ingredients: [], result: null, activeSwaps: new Set() };

// ---------- helpers ----------
function show(id, visible = true) { $(id).hidden = !visible; }

function setStatus(id, text, isError = false) {
  const el = $(id);
  el.textContent = text;
  el.classList.toggle("error", isError);
  el.hidden = !text;
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c != null) node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// Shrink the photo before sending: phone photos are too big for a quick upload.
function resizeImage(file, maxSide = 1568) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      URL.revokeObjectURL(img.src);
      resolve(dataUrl);
    };
    img.onerror = () => reject(new Error("That file doesn't look like a photo."));
    img.src = URL.createObjectURL(file);
  });
}

// ---------- household ----------
async function loadHousehold() {
  try {
    const h = await (await fetch("/api/household")).json();
    const names = h.members.map((m) => m.name).join(", ");
    const notes = h.members.flatMap((m) => [
      ...m.allergies.map((a) => `${m.name}: ${a} allergy`),
      ...m.dislikes.map((d) => `${m.name} won't eat ${d}`),
    ]);
    $("household").textContent = `Cooking for ${names} · ${notes.join(" · ")} · about ${h.usual_time_mins} min tonight`;
  } catch {
    $("household").textContent = "";
  }
}

// ---------- step 1: photo ----------
$("photo").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  show("step-ingredients", false);
  show("step-result", false);
  try {
    const dataUrl = await resizeImage(file);
    $("preview").src = dataUrl;
    show("preview");
    setStatus("photo-status", "Looking in your fridge…");
    const { ingredients } = await postJson("/api/ingredients", {
      image: dataUrl.split(",")[1],
      mediaType: "image/jpeg",
    });
    state.ingredients = ingredients.map((i) => ({ name: i.name, unsure: i.confidence === "low" }));
    setStatus("photo-status", "");
    renderChips();
    show("step-ingredients");
    $("step-ingredients").scrollIntoView({ behavior: "smooth" });
  } catch (err) {
    setStatus("photo-status", err.message, true);
  } finally {
    e.target.value = "";
  }
});

// ---------- step 2: ingredients ----------
function renderChips() {
  const list = $("chips");
  list.replaceChildren(
    ...state.ingredients.map((item, idx) =>
      el("li", {},
        el("button", {
          type: "button",
          class: item.unsure ? "unsure" : "",
          "aria-label": `Remove ${item.name}`,
          onclick: () => { state.ingredients.splice(idx, 1); renderChips(); },
        }, item.name)
      )
    )
  );
  if (state.ingredients.length === 0) list.append(el("li", { class: "muted" }, "Nothing yet. Add what you have."));
}

$("add-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const value = $("add-input").value.trim().toLowerCase();
  if (value && !state.ingredients.some((i) => i.name === value)) {
    state.ingredients.push({ name: value, unsure: false });
    renderChips();
  }
  $("add-input").value = "";
});

$("pick-btn").addEventListener("click", async () => {
  const btn = $("pick-btn");
  btn.disabled = true;
  setStatus("pick-status", "Checking your shelf…");
  try {
    state.result = await postJson("/api/pick", { ingredients: state.ingredients.map((i) => i.name) });
    state.activeSwaps = new Set();
    setStatus("pick-status", "");
    renderResult();
    show("step-result");
    $("step-result").scrollIntoView({ behavior: "smooth" });
  } catch (err) {
    setStatus("pick-status", err.message, true);
  } finally {
    btn.disabled = false;
  }
});

// ---------- step 3: result ----------
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Apply the chosen swaps to the have / need lists.
function applySwaps(r, swaps) {
  let have = [...(r.have ?? [])];
  let missing = [...(r.missing ?? [])];
  for (const s of swaps) {
    have = have.filter((i) => !same(i, s.from));
    missing = missing.filter((i) => !same(i, s.from));
    const target = s.have_it ? have : missing;
    if (![...have, ...missing].some((i) => same(i, s.to))) target.push(s.to);
  }
  return { have, missing };
}

function toggleSwap(idx) {
  const swaps = state.result.pick.swaps;
  if (state.activeSwaps.has(idx)) {
    state.activeSwaps.delete(idx);
  } else {
    // Only one swap per ingredient at a time.
    for (const other of [...state.activeSwaps]) {
      if (same(swaps[other].from, swaps[idx].from)) state.activeSwaps.delete(other);
    }
    state.activeSwaps.add(idx);
  }
  renderPick(state.result.pick);
}

function renderPick(r) {
  const swaps = r.swaps ?? [];
  const active = swaps.filter((_, i) => state.activeSwaps.has(i));
  const { have, missing } = applySwaps(r, active);
  const listBlock = (title, items, cls) =>
    el("div", { class: cls },
      el("h4", {}, title),
      items.length ? el("ul", {}, items.map((i) => el("li", {}, i))) : el("p", { class: "muted" }, "Nothing")
    );
  $("pick").replaceChildren(
    el("h2", {}, r.title),
    el("p", { class: "source" }, el("strong", {}, r.writer), `, ${r.book_title}, page ${r.page}`),
    el("p", { class: "why" }, el("strong", {}, "Why this? "), r.why),
    swaps.length
      ? el("div", { class: "swaps" },
          el("h4", {}, "Swaps"),
          el("div", { class: "swap-row" },
            swaps.map((s, i) =>
              el("button", {
                type: "button",
                class: "swap",
                "aria-pressed": String(state.activeSwaps.has(i)),
                onclick: () => toggleSwap(i),
              }, `${s.from} → ${s.to}`)
            )
          )
        )
      : null,
    active.length
      ? el("div", { class: "changes" },
          el("h4", {}, "Your changes"),
          el("ul", {}, active.map((s) => el("li", {}, el("strong", {}, `${s.to}: `), s.how)))
        )
      : null,
    el("div", { class: "lists" },
      listBlock("You have", have, "have"),
      listBlock("You need", missing, "missing")
    ),
    el("p", { class: "meta" }, `About ${r.time_mins} minutes · open the book at page ${r.page}`)
  );
}

function renderResult() {
  const { pick, alternatives } = state.result;
  renderPick(pick);
  show("alt-heading", alternatives.length > 0);
  $("alternatives").replaceChildren(
    ...alternatives.map((a, idx) =>
      el("button", {
        type: "button",
        class: "alt",
        onclick: () => {
          // Swap the chosen alternative into the main card.
          const old = state.result.pick;
          state.result.pick = { ...a, have: a.have ?? [] };
          state.activeSwaps = new Set();
          state.result.alternatives[idx] = old;
          renderResult();
          $("pick").scrollIntoView({ behavior: "smooth" });
        },
      },
        el("strong", {}, a.title),
        el("span", {}, `${a.writer}, ${a.book_title} p.${a.page} · ${a.why}`)
      )
    )
  );
}

$("restart").addEventListener("click", () => {
  state.ingredients = [];
  state.result = null;
  show("step-ingredients", false);
  show("step-result", false);
  show("preview", false);
  window.scrollTo({ top: 0, behavior: "smooth" });
});

loadHousehold();
