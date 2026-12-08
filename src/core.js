import { pref } from "./prefs.js";
// crypto.randomUUID needs a secure context (https or localhost). Over plain
// http on a LAN address it is undefined, so fall back to a UUID v4 built from
// Math.random.
export const id = () => {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
};
export function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export function parsePairs(text, delimiter = "auto") {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const separator =
        delimiter === "auto" ? /\t|\s+[—–-]\s+|:\s+|\s*\|\s*/ : delimiter;
      const [term, ...rest] = line.split(separator);
      return {
        id: id(),
        term: term.trim(),
        definition: rest
          .join(typeof separator === "string" ? separator : " ")
          .trim(),
      };
    })
    .filter((c) => c.term && c.definition);
}
export function fromNotes(text) {
  const pairs = parsePairs(text);
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/u)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const sentence of sentences) {
    if (parsePairs(sentence).length) continue;
    const match = sentence.match(
      /^(.{2,85}?)\s+(is|are|refers to|means|describes|consists of)\s+(.+)$/i,
    );
    if (match)
      pairs.push({
        id: id(),
        term: match[1],
        definition: match[3].replace(/\.$/, ""),
      });
    else if (sentence.split(/\s+/).length >= 5) {
      const word = sentence
        .match(/[\p{L}]{4,}/gu)
        ?.sort((a, b) => b.length - a.length)[0];
      if (word)
        pairs.push({
          id: id(),
          term: word,
          definition: sentence.replace(word, "_____"),
        });
    }
  }
  return pairs;
}
// The parts of an answer written as a comma-separated list, like
// "big, large, huge". Commas inside numbers ("1,000") don't split.
export const answerParts = (answer) =>
  String(answer ?? "")
    .split(/(?<!\d),|,(?!\d)/)
    .map((s) => s.trim())
    .filter(Boolean);
// split: the set accepts each comma-separated part as a correct answer on
// its own. Typing several parts ("large, big") is fine as long as each one
// is among them.
export function grade(value, answer, flexible = false, split = false) {
  const normalize = (s) =>
    s.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
  const soft = (s) =>
    normalize(s)
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/[^\p{L}\p{N}\s]/gu, "")
      .replace(/^(the|a|an)\s+/, "");
  const same = (v, a) =>
    flexible
      ? !!soft(v) && [a, ...a.split(/\s*;\s*/)].some((s) => soft(s) === soft(v))
      : normalize(v) === normalize(a);
  if (same(value, answer)) return true;
  if (!split) return false;
  const options = answerParts(answer),
    typed = answerParts(value);
  return (
    options.length > 1 &&
    typed.length > 0 &&
    typed.every((t) => options.some((o) => same(t, o)))
  );
}
// rank(correct, candidates) may order wrong answers by similarity (embeddings)
// so multiple choice offers look-alikes; three are drawn from the closest six.
export function makeQuestion(card, cards, type, reverse = false, rank) {
  const a = reverse ? "definition" : "term",
    p = reverse ? "term" : "definition";
  const correct = card[a],
    accepted = new Set(cards.filter((c) => c[p] === card[p]).map((c) => c[a]));
  const custom = (card.distractors || []).filter((v) => v && !accepted.has(v)),
    pool = [...new Set(cards.map((c) => c[a]))].filter(
      (v) => v && !accepted.has(v) && !custom.includes(v),
    ),
    ranked = rank?.(correct, pool);
  const distractors = [
    ...shuffle(custom),
    ...(ranked ? shuffle(ranked.slice(0, 6)) : shuffle(pool)),
  ].slice(0, 3);
  const displayed =
    type === "True / false" && distractors.length && Math.random() < 0.5
      ? distractors[0]
      : correct;
  return {
    card,
    prompt: card[p],
    correct,
    accepted: [...accepted],
    displayed,
    type,
    reverse,
    image: card[p + "Image"],
    choices: shuffle([correct, ...distractors]),
    truth: displayed === correct,
  };
}
export const languages = [
  ["", "Detect automatically"],
  ["en-US", "English (US)"],
  ["en-GB", "English (UK)"],
  ["el-GR", "Greek"],
  ["es-ES", "Spanish (Spain)"],
  ["es-MX", "Spanish (Mexico)"],
  ["fr-FR", "French"],
  ["de-DE", "German"],
  ["it-IT", "Italian"],
  ["pt-BR", "Portuguese (Brazil)"],
  ["pt-PT", "Portuguese (Portugal)"],
  ["nl-NL", "Dutch"],
  ["ru-RU", "Russian"],
  ["pl-PL", "Polish"],
  ["tr-TR", "Turkish"],
  ["sv-SE", "Swedish"],
  ["he-IL", "Hebrew"],
  ["ar-SA", "Arabic"],
  ["hi-IN", "Hindi"],
  ["ja-JP", "Japanese"],
  ["ko-KR", "Korean"],
  ["zh-CN", "Chinese (Mandarin)"],
];
// Pick a language from the writing system when the set does not name one.
export function detectLanguage(text = "") {
  if (/[\u0370-\u03ff\u1f00-\u1fff]/.test(text)) return "el-GR";
  if (/[\u0400-\u04ff]/.test(text)) return "ru-RU";
  if (/[\u0590-\u05ff]/.test(text)) return "he-IL";
  if (/[\u0600-\u06ff]/.test(text)) return "ar-SA";
  if (/[\u0900-\u097f]/.test(text)) return "hi-IN";
  if (/[\u3040-\u30ff]/.test(text)) return "ja-JP";
  if (/[\uac00-\ud7af]/.test(text)) return "ko-KR";
  if (/[\u4e00-\u9fff]/.test(text)) return "zh-CN";
  if (/[\u00f1\u00bf\u00a1]/i.test(text)) return "es-ES";
  return "en-US";
}
export const sideLanguage = (set, side, text) =>
  set?.[side + "Lang"] || detectLanguage(text);
let currentAudio = null,
  speechToken = 0,
  speaking = false;
// Tells the app (the status pill) when something starts or stops being
// read aloud, and by which voice.
function setSpeaking(on, source = "") {
  if (on === speaking && !on) return;
  speaking = on;
  globalThis.dispatchEvent?.(new CustomEvent("quizmax-speech", { detail: { speaking: on, source } }));
}
export function stopSpeaking() {
  speechToken++;
  setSpeaking(false);
  if (currentAudio) {
    currentAudio.onended = currentAudio.onerror = null;
    currentAudio.pause();
    currentAudio = null;
  }
  globalThis.speechSynthesis?.cancel();
}
// Browsers ship many voices; prefer the natural-sounding ones for a language.
function bestVoice(lang) {
  const voices = globalThis.speechSynthesis?.getVoices() || [],
    base = lang.slice(0, 2).toLowerCase(),
    fit = voices.filter((v) => v.lang?.toLowerCase().startsWith(base));
  const rank = (v) =>
    (v.lang === lang ? 4 : 0) +
    (/natural|neural|premium|enhanced|siri/i.test(v.name) ? 8 : 0) +
    (/google/i.test(v.name) ? 3 : 0) +
    (v.localService ? 1 : 0);
  return fit.sort((a, b) => rank(b) - rank(a))[0];
}
globalThis.speechSynthesis?.getVoices();
function browserSpeak(text, { lang, rate, onEnd }, token) {
  if (!globalThis.speechSynthesis) {
    onEnd?.();
    return false;
  }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = rate * 0.95;
  const voice = bestVoice(lang);
  if (voice) u.voice = voice;
  const finish = () => {
    if (token !== speechToken) return;
    setSpeaking(false);
    onEnd?.();
  };
  u.onstart = () => token === speechToken && setSpeaking(true, "browser");
  u.onend = finish;
  u.onerror = finish;
  speechSynthesis.speak(u);
  return true;
}
// The chosen ElevenLabs voice id, "" for the default, or "browser".
export const voiceChoice = () => pref("voice") || "";
let warned = false;
// Tell the app once why ElevenLabs was skipped (missing key, quota, offline).
async function reportFallback(url) {
  if (warned) return;
  warned = true;
  let reason = "ElevenLabs is unavailable, so your browser\u2019s voice is reading instead.";
  try {
    const r = await fetch(url);
    if (!r.ok) reason = ((await r.json()).error || reason) + " Using your browser\u2019s voice for now.";
  } catch {}
  globalThis.dispatchEvent?.(new CustomEvent("quizmax-voice", { detail: reason }));
}
// Speak with an ElevenLabs voice through the local server, falling back to the
// browser's best voice offline, in the standalone file, or when ElevenLabs is
// not set up. Options: lang, rate (0.7\u20131.2 for ElevenLabs), alt (second
// voice), voice (an ElevenLabs id), onEnd.
export function speak(text, options = {}) {
  const opts = typeof options === "function" ? { onEnd: options } : options;
  const clean = String(text || "").trim();
  stopSpeaking();
  const token = speechToken,
    settings = {
      lang: opts.lang || detectLanguage(clean),
      rate: Math.min(1.5, Math.max(0.5, opts.rate || Number(pref("voiceRate")) || 1)),
      onEnd: opts.onEnd,
    };
  if (!clean) {
    opts.onEnd?.();
    return false;
  }
  const voice = opts.voice ?? voiceChoice();
  if (
    voice === "browser" ||
    globalThis.location?.protocol === "file:" ||
    globalThis.navigator?.onLine === false ||
    typeof Audio === "undefined"
  )
    return browserSpeak(clean, settings, token);
  const params = new URLSearchParams({ text: clean, lang: settings.lang });
  if (settings.rate !== 1) params.set("rate", String(settings.rate));
  if (opts.alt) params.set("alt", "1");
  if (voice) params.set("voice", voice);
  const url = "/api/tts?" + params,
    audio = new Audio(url);
  currentAudio = audio;
  let fellBack = false;
  const fallback = () => {
    if (fellBack || token !== speechToken) return;
    fellBack = true;
    currentAudio = null;
    reportFallback(url);
    browserSpeak(clean, settings, token);
  };
  audio.onended = () => {
    if (token !== speechToken) return;
    currentAudio = null;
    setSpeaking(false);
    settings.onEnd?.();
  };
  audio.onerror = fallback;
  // Lets the usage bar refresh after ElevenLabs reads something.
  audio.onplaying = () => {
    if (token !== speechToken) return;
    setSpeaking(true, "elevenlabs");
    globalThis.dispatchEvent?.(new CustomEvent("quizmax-tts"));
  };
  audio.play().catch((e) => {
    // A blocked autoplay is not a voice failure; anything else falls back.
    if (e?.name !== "NotAllowedError") fallback();
  });
  return true;
}
export const emptyCard = () => ({ id: id(), term: "", definition: "" });
export function download(name, data, type = "application/json") {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = Object.assign(document.createElement("a"), {
    href: url,
    download: name,
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function fileData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
export { documentText as readFileText } from "./documents.js";
// A page with unsaved work can hold navigation: the guard gets the path the
// user is heading to and returns true when it has taken over (for example to
// ask "discard this set?"), and the page then calls go() itself.
let leaveGuard = null;
export const guardLeave = (fn) => {
  leaveGuard = fn;
  return () => {
    if (leaveGuard === fn) leaveGuard = null;
  };
};
export const blockedLeave = (path) => !!leaveGuard?.(path);
export const go = (path) => {
  if (blockedLeave(path)) return;
  location.hash = path;
};
export const routeFor = (section, value) =>
  "/" + section + "/" + encodeURIComponent(value);
export function validSet(s) {
  return (
    s &&
    typeof s.id === "string" &&
    typeof s.title === "string" &&
    Array.isArray(s.cards) &&
    s.cards.length > 0 &&
    new Set(s.cards.map((c) => c?.id)).size === s.cards.length &&
    (s.folder == null || typeof s.folder === "string") &&
    (s.description == null || typeof s.description === "string") &&
    (!s.diagram ||
      (typeof s.diagram.image === "string" &&
        Array.isArray(s.diagram.points) &&
        s.diagram.points.every(
          (p) =>
            p &&
            typeof p.id === "string" &&
            Number.isFinite(p.x) &&
            Number.isFinite(p.y),
        ))) &&
    s.cards.every(
      (c) =>
        c &&
        typeof c.id === "string" &&
        (!c.distractors ||
          (Array.isArray(c.distractors) &&
            c.distractors.every((d) => typeof d === "string"))) &&
        (c.notes == null || typeof c.notes === "string") &&
        typeof c.term === "string" &&
        typeof c.definition === "string" &&
        c.term.trim() &&
        c.definition.trim(),
    )
  );
}
