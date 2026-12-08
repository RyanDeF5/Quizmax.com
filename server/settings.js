// Server-side settings chosen on the Settings page: the AI server and models,
// the ElevenLabs voice and model, and API keys. Stored in
// <data dir>/settings.json. Keys are encrypted with AES-256-GCM; the
// encryption key lives in the macOS Keychain (or, elsewhere, in a 0600 key
// file beside the data). Key values are never sent back to the browser.
import { execFile } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";
import { prompts as defaultPrompts } from "../src/prompts.js";

const KEYCHAIN = { service: "Quizmax", account: "settings-encryption-key" };
const run = (cmd, args) =>
  new Promise((resolve, reject) =>
    execFile(cmd, args, { timeout: 8000 }, (err, out) =>
      err ? reject(err) : resolve(String(out).trim()),
    ),
  );

let master = null;
// The 32-byte encryption key: from the Keychain on macOS, else a key file.
async function masterKey(dir) {
  if (master) return master;
  const useKeychain =
    process.platform === "darwin" && process.env.QUIZMAX_SECRET_STORE !== "file";
  if (useKeychain) {
    const args = ["-s", KEYCHAIN.service, "-a", KEYCHAIN.account];
    try {
      master = {
        key: Buffer.from(await run("security", ["find-generic-password", ...args, "-w"]), "hex"),
        store: "macOS Keychain",
      };
    } catch {
      const hex = randomBytes(32).toString("hex");
      try {
        await run("security", ["add-generic-password", ...args, "-U", "-w", hex]);
        master = { key: Buffer.from(hex, "hex"), store: "macOS Keychain" };
      } catch {}
    }
    if (master?.key.length === 32) return master;
    master = null;
  }
  const file = join(dir, ".settings-key");
  try {
    master = { key: Buffer.from(await readFile(file, "utf8"), "hex"), store: "key file" };
  } catch {
    const hex = randomBytes(32).toString("hex");
    await mkdir(dir, { recursive: true });
    await writeFile(file, hex, { mode: 0o600 });
    master = { key: Buffer.from(hex, "hex"), store: "key file" };
  }
  return master;
}

export function encrypt(text, key) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv),
    data = Buffer.concat([cipher.update(String(text), "utf8"), cipher.final()]);
  return {
    v: 1,
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64"),
    hint: String(text).slice(-4),
  };
}
export function decrypt(box, key) {
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(box.iv, "base64"));
  decipher.setAuthTag(Buffer.from(box.tag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(box.data, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

const file = (dir) => join(dir, "settings.json");
async function read(dir) {
  try {
    return JSON.parse(await readFile(file(dir), "utf8"));
  } catch {
    return {};
  }
}
async function write(dir, value) {
  await mkdir(dir, { recursive: true });
  const tmp = file(dir) + "." + randomBytes(6).toString("hex");
  await writeFile(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
  await rename(tmp, file(dir));
}

// Plain settings the page may change, with their allowed values.
const fields = {
  "ai.url": (v) => v === "" || /^https?:\/\/[^\s]{1,200}$/.test(v),
  "ai.chatModel": (v) => v.length <= 200,
  "ai.embedModel": (v) => v.length <= 200,
  "voice.model": (v) =>
    ["", "eleven_flash_v2_5", "eleven_turbo_v2_5", "eleven_multilingual_v2", "eleven_v3"].includes(v),
  "voice.voiceId": (v) => v === "" || /^[A-Za-z0-9]{10,40}$/.test(v),
  "voice.monthlyLimit": (v) => v === "" || (/^\d{1,9}$/.test(v) && Number(v) > 0),
};
// Every AI instruction can be rewritten on the Settings page. "" restores the
// built-in prompt.
for (const task of Object.keys(defaultPrompts))
  fields["prompts." + task] = (v) => v.length <= 8000;
const SECRETS = { elevenlabs: "ELEVENLABS_API_KEY" };

// process.env with the Settings page's choices layered on top.
export async function effectiveEnv(dir, env = process.env) {
  const s = await read(dir),
    out = { ...env };
  if (s.ai?.url) out.QUIZMAX_AI_URL = s.ai.url;
  if (s.ai?.chatModel) out.QUIZMAX_AI_MODEL = s.ai.chatModel;
  if (s.ai?.embedModel) out.QUIZMAX_EMBED_MODEL = s.ai.embedModel;
  if (s.voice?.model) out.ELEVENLABS_MODEL = s.voice.model;
  if (s.voice?.voiceId) out.ELEVENLABS_VOICE_ID = s.voice.voiceId;
  if (s.voice?.monthlyLimit) out.ELEVENLABS_MONTHLY_LIMIT = s.voice.monthlyLimit;
  const custom = Object.fromEntries(Object.entries(s.prompts || {}).filter(([, v]) => v));
  if (Object.keys(custom).length) out.prompts = custom;
  for (const [name, variable] of Object.entries(SECRETS)) {
    const box = s.secrets?.[name];
    if (!box) continue;
    try {
      out[variable] = decrypt(box, (await masterKey(dir)).key);
    } catch {
      out[variable] = "";
      out[variable + "_UNREADABLE"] = "1";
    }
  }
  return out;
}

// What the Settings page shows. Secrets appear only as set/unset and their
// last four characters.
export async function publicSettings(dir, env = process.env) {
  const s = await read(dir),
    secrets = {};
  for (const [name, variable] of Object.entries(SECRETS)) {
    const box = s.secrets?.[name];
    secrets[name] = box
      ? { set: true, hint: box.hint || "", source: "settings", savedAt: box.savedAt || null }
      : env[variable]
        ? { set: true, hint: String(env[variable]).slice(-4), source: ".env.local" }
        : { set: false };
  }
  return {
    ai: { url: "", chatModel: "", embedModel: "", ...s.ai },
    voice: { model: "", voiceId: "", monthlyLimit: "", ...s.voice },
    prompts: Object.fromEntries(Object.entries(s.prompts || {}).filter(([, v]) => v)),
    secrets,
    defaults: {
      aiUrl: env.QUIZMAX_AI_URL || "",
      chatModel: env.QUIZMAX_AI_MODEL || "",
      embedModel: env.QUIZMAX_EMBED_MODEL || "",
    },
    store: s.secrets && Object.keys(s.secrets).length ? (await masterKey(dir)).store : null,
    dataDir: dir.startsWith(homedir()) ? "~" + dir.slice(homedir().length) : dir,
  };
}

// Apply a change from the page: { ai: {...}, voice: {...}, secrets: { name:
// "new key" | null } }. Throws with a message on invalid input.
export async function saveSettings(dir, patch = {}) {
  const s = await read(dir);
  for (const group of ["ai", "voice", "prompts"])
    for (const [k, raw] of Object.entries(patch[group] || {})) {
      const check = fields[group + "." + k],
        v = String(raw ?? "").trim();
      if (!check) throw Error("Unknown setting: " + group + "." + k);
      if (!check(v)) throw Error("That value isn’t valid for " + k + ".");
      s[group] = { ...s[group], [k]: v };
    }
  for (const [name, value] of Object.entries(patch.secrets || {})) {
    if (!SECRETS[name]) throw Error("Unknown key: " + name);
    s.secrets = { ...s.secrets };
    if (value === null || value === "") delete s.secrets[name];
    else {
      const clean = String(value).trim();
      if (clean.length < 10 || clean.length > 300 || /\s/.test(clean))
        throw Error("That doesn’t look like an API key.");
      if (name === "elevenlabs" && !clean.startsWith("sk_"))
        throw Error(
          "That looks like the key’s ID. ElevenLabs keys start with sk_ and are shown only once, when you create or rotate the key.",
        );
      s.secrets[name] = {
        ...encrypt(clean, (await masterKey(dir)).key),
        savedAt: Date.now(),
      };
    }
  }
  await write(dir, s);
}
