// ElevenLabs text-to-speech, ported from greekdict (src/lib/tts.ts and
// src/lib/voices.ts). Clips are cached on disk so each one is synthesized
// once. Without ELEVENLABS_API_KEY the route reports 503 and the browser
// falls back to its own best voice.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Curated ElevenLabs premade voices (the same list greekdict offers). They all
// speak every language the multilingual models support.
export const VOICES = [
  {
    id: "JBFqnCBsd6RMkjVDRZzb",
    name: "George",
    desc: "British · mature storyteller",
    gender: "m",
  },
  {
    id: "onwK4e9ZLuTAKqWW03F9",
    name: "Daniel",
    desc: "British · formal broadcaster",
    gender: "m",
  },
  {
    id: "pFZP5JQG7iQjIQuC4Bku",
    name: "Lily",
    desc: "British · velvety, warm",
    gender: "f",
  },
  {
    id: "Xb7hH8MSUJpSbSDYk0k2",
    name: "Alice",
    desc: "British · clear educator",
    gender: "f",
  },
  {
    id: "pqHfZKP75CvOlQylNhV4",
    name: "Bill",
    desc: "American · wise, older",
    gender: "m",
  },
  {
    id: "nPczCjzI2devNBz1zQrb",
    name: "Brian",
    desc: "American · deep, resonant",
    gender: "m",
  },
  {
    id: "CwhRBWXzGAHq8TQ4Fs17",
    name: "Roger",
    desc: "American · resonant, classy",
    gender: "m",
  },
  {
    id: "EXAVITQu4vr4xnSDxMaL",
    name: "Sarah",
    desc: "American · clear, neutral",
    gender: "f",
  },
];
export const DEFAULT_VOICE_ID = "JBFqnCBsd6RMkjVDRZzb"; // George, greekdict's default

// Languages the Flash/Turbo v2.5 models can be told to use. Pinning the
// language stops short words (e.g. Spanish "la casa") being read as English.
const ENFORCEABLE = new Set(
  "en ja zh de hi fr ko pt it es id nl tr fil pl sv bg ro ar cs el fi hr ms sk da ta uk ru hu no vi".split(
    " ",
  ),
);

const key = (env) => String(env.ELEVENLABS_API_KEY || "").trim();
export const configured = (env = process.env) => !!key(env);
const modelOf = (env) =>
  String(env.ELEVENLABS_MODEL || "").trim() || "eleven_flash_v2_5";
const isValidVoice = (id) => VOICES.some((v) => v.id === id);

// The requested voice if it is one of ours, else the configured default. The
// alternate (second podcast host) is a voice of the other gender.
export function voiceFor(requested, alt = false, env = process.env) {
  const fallback = String(env.ELEVENLABS_VOICE_ID || "").trim();
  const main = isValidVoice(requested)
    ? requested
    : isValidVoice(fallback)
      ? fallback
      : DEFAULT_VOICE_ID;
  if (!alt) return main;
  const gender = VOICES.find((v) => v.id === main).gender;
  return gender === "f" ? "nPczCjzI2devNBz1zQrb" : "EXAVITQu4vr4xnSDxMaL"; // Brian / Sarah
}

// Request body for one clip, following each model's rules. Exported for tests.
// Eleven v3 only accepts stability 0, 0.5 or 1 and no speed or speaker boost;
// Flash/Turbo v2.5 can pin the language.
export function requestBody(
  text,
  { lang = "en-US", rate = 1, model = "eleven_flash_v2_5" } = {},
) {
  const code = String(lang).slice(0, 2).toLowerCase();
  if (model === "eleven_v3")
    return {
      text,
      model_id: model,
      voice_settings: { stability: 0.5, similarity_boost: 0.75 },
    };
  const enforce = /_v2_5$/.test(model) && ENFORCEABLE.has(code);
  return {
    text,
    model_id: model,
    ...(enforce ? { language_code: code } : {}),
    // greekdict's calm, consistent settings: high stability, no style boost.
    voice_settings: {
      stability: 0.85,
      similarity_boost: 0.75,
      style: 0,
      use_speaker_boost: false,
      speed: Math.min(1.2, Math.max(0.7, Number(rate) || 1)),
    },
  };
}

export class VoiceError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// A clearer message when ElevenLabs says the key itself is wrong.
function keyProblem(message = "") {
  if (/key id used as api key|start with 'sk_'/i.test(message))
    return "That’s the key’s ID, not the key. In ElevenLabs → API Keys, create or rotate a key and copy the value that starts with sk_ (it’s shown only once), then paste it in Settings → Voices.";
  if (/invalid.*api key|api key.*invalid/i.test(message)) return "The ElevenLabs API key was rejected.";
  return "";
}
// ElevenLabs' own explanation from an error response, if it gave one.
async function reasonFrom(r) {
  try {
    const body = await r.json(),
      d = body.detail;
    return { status: d?.status || "", message: d?.message || (typeof d === "string" ? d : "") };
  } catch {
    return { status: "", message: "" };
  }
}

async function elevenLabs(text, voice, options, env) {
  const send = (body) =>
    fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`,
      {
        method: "POST",
        signal: AbortSignal.timeout(25000),
        headers: { "xi-api-key": key(env), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
  const model = modelOf(env);
  let r = await send(requestBody(text, { ...options, model }));
  // A model that rejects some voice setting still reads plain requests.
  if (r.status === 400 || r.status === 422) {
    const first = await reasonFrom(r);
    r = await send({ text, model_id: model });
    if (!r.ok && r.status !== 401 && r.status !== 402 && r.status !== 429) {
      const second = await reasonFrom(r),
        message = second.message || first.message || "error " + r.status;
      throw new VoiceError(
        keyProblem(message) ||
          "ElevenLabs couldn’t read this with " + model + ": " + message.replace(/\.+$/, "") +
            (/model|setting|stability|language/i.test(message) ? ". Try another voice model in Settings → Voices." : "."),
        /api key/i.test(message) ? 401 : 502,
      );
    }
  }
  if (!r.ok) {
    const why = await reasonFrom(r);
    const reason = keyProblem(why.message) || (
      r.status === 401
        ? /permission/i.test(why.status + why.message)
          ? "Your ElevenLabs key needs the Text to Speech permission. Turn it on at elevenlabs.io → API Keys."
          : "The ElevenLabs API key was rejected."
        : r.status === 429 || r.status === 402
          ? why.message || "The ElevenLabs character quota is used up."
          : "ElevenLabs couldn’t read this text: " + (why.message || "error " + r.status) + ".");
    throw new VoiceError(reason, [401, 402, 429].includes(r.status) ? r.status : 502);
  }
  const cost =
    Number(r.headers.get("character-cost") || r.headers.get("x-character-count")) ||
    text.length;
  return { audio: Buffer.from(await r.arrayBuffer()), cost };
}

// Characters this Quizmax has sent to ElevenLabs this month. Used for the
// usage bar when the key can't read the account's own numbers.
const month = () => new Date().toISOString().slice(0, 7);
async function readUsage(dir) {
  try {
    const u = JSON.parse(await readFile(join(dir, "voice-usage.json"), "utf8"));
    return u.month === month() ? u : { month: month(), chars: 0, clips: 0 };
  } catch {
    return { month: month(), chars: 0, clips: 0 };
  }
}
let usageWrite = Promise.resolve();
function addUsage(dir, chars) {
  usageWrite = usageWrite
    .then(async () => {
      const u = await readUsage(dir);
      u.chars += chars;
      u.clips += 1;
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, "voice-usage.json"), JSON.stringify(u));
    })
    .catch(() => {});
  return usageWrite;
}

export async function synthesize(
  text,
  { lang = "en-US", alt = false, rate = 1, voice, dir, env = process.env } = {},
) {
  if (!configured(env))
    throw new VoiceError(
      env.ELEVENLABS_API_KEY_UNREADABLE
        ? "Your saved ElevenLabs key couldn’t be unlocked. Enter it again in Settings → Voices."
        : "Add your ElevenLabs API key in Settings → Voices.",
      503,
    );
  const id = voiceFor(voice, alt, env),
    speed = Math.min(1.2, Math.max(0.7, Number(rate) || 1)),
    hash = createHash("sha1")
      .update(["el1", modelOf(env), id, lang, speed, text].join("|"))
      .digest("hex"),
    folder = dir && join(dir, "tts-cache"),
    file = folder && join(folder, hash + ".mp3");
  if (file) {
    try {
      return await readFile(file);
    } catch {}
  }
  const { audio, cost } = await elevenLabs(text, id, { lang, rate: speed }, env);
  if (dir) addUsage(dir, cost);
  if (file && audio.length > 500) {
    await mkdir(folder, { recursive: true });
    await writeFile(file, audio).catch(() => {});
  }
  return audio;
}

// Status and monthly usage for Settings and the usage bar. Exact numbers come
// from ElevenLabs when the key may read the account; otherwise Quizmax counts
// what it has sent this month against the limit chosen in Settings.
export async function voiceStatus(env = process.env, dir) {
  const base = {
    configured: configured(env),
    ...(env.ELEVENLABS_API_KEY_UNREADABLE
      ? { error: "Your saved ElevenLabs key couldn’t be unlocked. Enter it again." }
      : {}),
    model: modelOf(env),
    defaultVoice: voiceFor(null, false, env),
    voices: VOICES,
    usage: null,
  };
  if (!base.configured) return base;
  try {
    const r = await fetch("https://api.elevenlabs.io/v1/user/subscription", {
      headers: { "xi-api-key": key(env) },
      signal: AbortSignal.timeout(8000),
    });
    if (r.ok) {
      const s = await r.json();
      base.usage = {
        used: s.character_count,
        limit: s.character_limit,
        resetsAt: s.next_character_count_reset_unix
          ? s.next_character_count_reset_unix * 1000
          : null,
        tier: s.tier,
        exact: true,
      };
      return base;
    }
    const why = await reasonFrom(r);
    if (keyProblem(why.message)) return { ...base, error: keyProblem(why.message) };
    if (r.status === 401 && !/permission/i.test(why.status + why.message))
      return { ...base, error: "The ElevenLabs API key was rejected." };
    base.permissionNote =
      "Your key can’t read account usage, so Quizmax counts the characters it sends. Turn on “User → Read” for the key at elevenlabs.io for exact numbers.";
  } catch {}
  if (dir) {
    const u = await readUsage(dir),
      now = new Date();
    base.usage = {
      used: u.chars,
      limit: Number(env.ELEVENLABS_MONTHLY_LIMIT) || 0,
      resetsAt: new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime(),
      exact: false,
    };
  }
  return base;
}
