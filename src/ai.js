// Browser helpers for the local AI: availability, embeddings and similarity.
const local = () =>
  globalThis.location?.protocol !== "file:" &&
  globalThis.navigator?.onLine !== false;

let status = null;
export function aiStatus(refresh = false) {
  if (!local()) return Promise.resolve({ chat: false, embed: false });
  if (!status || refresh)
    status = fetch("/api/ai/status")
      .then((r) =>
        r.ok && r.headers.get("content-type")?.includes("json") ? r.json() : {},
      )
      .catch(() => ({}))
      .then((s) => ({ chat: !!s.chat, embed: !!s.embed, ...s }));
  return status;
}

const vectors = new Map();
// Vectors for texts (null entries when embeddings are unavailable).
export async function embed(texts) {
  const missing = [...new Set(texts.filter((t) => t && !vectors.has(t)))];
  if (missing.length) {
    if (!(await aiStatus()).embed) return texts.map(() => null);
    try {
      for (let i = 0; i < missing.length; i += 500) {
        const batch = missing.slice(i, i + 500),
          r = await fetch("/api/embed", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ texts: batch }),
          });
        if (!r.ok) break;
        (await r.json()).vectors.forEach((v, j) => vectors.set(batch[j], v));
      }
    } catch {}
  }
  return texts.map((t) => vectors.get(t) || null);
}
export const cachedVector = (text) => vectors.get(text) || null;

export function cosine(a, b) {
  if (!a || !b) return 0;
  let dot = 0,
    na = 0,
    nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na * nb) || 1);
}

// Orders candidate wrong answers from most to least similar to the correct
// one, so multiple choice offers plausible look-alikes. Returns null when no
// vectors are cached yet (callers then shuffle).
export function similarFirst(correct, candidates) {
  const target = cachedVector(correct);
  if (!target || !candidates.every((c) => vectors.has(c))) return null;
  return [...candidates].sort(
    (a, b) => cosine(target, cachedVector(b)) - cosine(target, cachedVector(a)),
  );
}

// **marked** words → [{text, mark}] runs for highlighting, and plain text.
export function marked(text = "") {
  return String(text)
    .split(/\*\*(.+?)\*\*/g)
    .map((part, i) => ({ text: part, mark: i % 2 === 1 }))
    .filter((p) => p.text);
}
export const plain = (text = "") => String(text).replace(/\*\*/g, "");
