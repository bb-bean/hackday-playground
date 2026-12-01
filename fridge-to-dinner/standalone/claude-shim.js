// Gives the page the same window.claude interface it has inside Claude,
// backed by this project's own server (server.js):
//   claude.use("sample") -> Claude via POST /api/sample (the API key stays on the server)
//   claude.use("db")     -> shared lists via /api/db, refreshed every few seconds so people see each other's changes
(() => {
  async function api(method, url, body) {
    let res;
    try {
      res = await fetch(url, {
        method,
        headers: body ? { "content-type": "application/json" } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw { code: "network" };
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw { code: data.code || "server_error", reason: data.reason };
    return data;
  }

  // Phone photos are large: shrink to at most 1568px on the long side and send as JPEG.
  async function toImage(file) {
    const MAX = 1568;
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      const s = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(bmp.width * s));
      c.height = Math.max(1, Math.round(bmp.height * s));
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close?.();
      return { media_type: "image/jpeg", data: c.toDataURL("image/jpeg", 0.85).split(",")[1] };
    } catch {
      throw { code: "image_rejected" };
    }
  }

  const sample = {
    limits: async () => ({ images: true }),
    json: async (prompt, opts = {}) => {
      const images = await Promise.all((opts.images || []).map(toImage));
      return (await api("POST", "/api/sample", { prompt, images, effort: opts.effort })).result;
    },
  };

  function collection(name) {
    const base = `/api/db/${encodeURIComponent(name)}`;
    const subs = new Set();
    let last = null, loaded = false, timer = null;
    const snapshot = (docs) => ({ docs: docs.map((d) => ({ id: d.id, data: () => d.data })) });
    async function poll() {
      try {
        const { docs } = await api("GET", base);
        loaded = true;
        const key = JSON.stringify(docs);
        if (key === last) return;
        last = key;
        subs.forEach((s) => s.next(snapshot(docs)));
      } catch (e) {
        // Only report a failure before the first load; later blips are retried on the next poll.
        if (!loaded) subs.forEach((s) => s.error?.(e));
      }
    }
    return {
      onSnapshot(next, error) {
        const sub = { next, error };
        subs.add(sub);
        poll();
        timer ??= setInterval(() => { if (!document.hidden) poll(); }, 3000);
        return () => subs.delete(sub);
      },
      doc(id) {
        const url = `${base}/${encodeURIComponent(id)}`;
        return {
          set: async (data) => { await api("PUT", url, data); await poll(); },
          update: async (data) => { await api("PATCH", url, data); await poll(); },
          delete: async () => { await api("DELETE", url); await poll(); },
        };
      },
    };
  }

  window.claude = {
    use: async (name) => (name === "sample" ? sample : name === "db" ? { collection } : null),
  };
})();
