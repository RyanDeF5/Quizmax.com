// Local AI on an OpenAI-compatible server (LM Studio on the Mac Studio). One
// chat model writes cards, sentences, explanations and grades; one embedding
// model powers search by meaning and harder multiple-choice options.
const base = (env) =>
  String(env.QUIZMAX_AI_URL || "")
    .trim()
    .replace(/\/+$/, "");
let detected = null,
  detectedAt = 0,
  detectedFor = "";

// Model ids come from .env.local, else from whatever the server has loaded.
export async function models(env = process.env) {
  const url = base(env);
  if (!url) return { chat: "", embed: "" };
  let chat = String(env.QUIZMAX_AI_MODEL || "").trim(),
    embed = String(env.QUIZMAX_EMBED_MODEL || "").trim();
  if (chat && embed) return { chat, embed };
  if (!detected || detectedFor !== url || Date.now() - detectedAt > 60000) {
    detectedFor = url;
    try {
      const r = await fetch(url + "/models", {
        signal: AbortSignal.timeout(5000),
      });
      const ids = (await r.json()).data.map((m) => m.id);
      detected = {
        chat: ids.find((id) => !/embed/i.test(id)) || "",
        embed: ids.find((id) => /embed/i.test(id)) || "",
      };
    } catch {
      detected = { chat: "", embed: "" };
    }
    detectedAt = Date.now();
  }
  return { chat: chat || detected.chat, embed: embed || detected.embed };
}

// The env handleAI reads, with the detected chat model filled in.
export async function chatEnv(env = process.env) {
  if (!base(env)) return env;
  return { ...env, QUIZMAX_AI_MODEL: (await models(env)).chat };
}

export async function aiStatus(env = process.env) {
  const url = base(env);
  if (!url)
    return {
      chat: false,
      embed: false,
      reason: "Set QUIZMAX_AI_URL in .env.local.",
    };
  try {
    const r = await fetch(url + "/models", {
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) throw Error();
    const ids = (await r.json()).data.map((m) => m.id),
      m = await models(env);
    return {
      chat: ids.includes(m.chat),
      embed: ids.includes(m.embed),
      model: m.chat,
      embedModel: m.embed,
    };
  } catch {
    return {
      chat: false,
      embed: false,
      reason: "The AI server at " + url + " is not reachable.",
    };
  }
}

// Embeddings, memoized per text so repeat searches and quizzes are instant.
const memo = new Map();
export async function embed(texts, env = process.env) {
  const url = base(env),
    { embed: model } = await models(env);
  if (!url || !model)
    return {
      status: 503,
      data: { error: "No embedding model is configured." },
    };
  const clean = texts.map((t) => String(t ?? "").slice(0, 2000));
  const missing = [...new Set(clean.filter((t) => !memo.has(t)))];
  try {
    for (let i = 0; i < missing.length; i += 64) {
      const batch = missing.slice(i, i + 64),
        r = await fetch(url + "/embeddings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(30000),
          body: JSON.stringify({ model, input: batch }),
        });
      if (!r.ok) throw Error();
      const { data } = await r.json();
      data.forEach((d, j) => memo.set(batch[d.index ?? j], d.embedding));
    }
  } catch {
    return {
      status: 502,
      data: { error: "The embedding model could not complete this request." },
    };
  }
  if (memo.size > 20000)
    [...memo.keys()].slice(0, 5000).forEach((k) => memo.delete(k));
  return { status: 200, data: { vectors: clean.map((t) => memo.get(t)) } };
}

// Every model a server offers, split into chat and embedding models, for the
// Settings page's pickers and its "Test connection" button.
export async function listModels(url) {
  const clean = String(url || "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//.test(clean)) return { ok: false, error: "Enter the server address, like http://localhost:1234/v1." };
  try {
    const r = await fetch(clean + "/models", { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw Error("The server answered " + r.status + ".");
    const ids = (await r.json()).data.map((m) => m.id);
    return {
      ok: true,
      chat: ids.filter((id) => !/embed/i.test(id)),
      embed: ids.filter((id) => /embed/i.test(id)),
    };
  } catch (e) {
    return { ok: false, error: e.message?.startsWith("The server") ? e.message : "Couldn’t reach " + clean + "." };
  }
}
