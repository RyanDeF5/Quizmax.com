// Preferences kept in this browser (appearance, audio, study defaults). The
// Settings page edits them; anything can read them with pref(name) and
// re-render on change with usePrefs(). Server-side settings (AI server,
// ElevenLabs key) live in server/settings.js instead.
import { useEffect, useState } from "react";

export const prefDefaults = {
  theme: "system", // system | light | dark
  motion: "full", // full | reduced
  statusBar: true, // usage and AI compute bars at the top
  sidebar: true, // left menu open (desktop); only the ☰ button changes it
  voice: "", // "" (default ElevenLabs voice) | voice id | "browser"
  voiceRate: 1, // 0.7–1.2
  autoplayAudio: false, // read each flashcard aloud when it appears or flips
  sound: true, // Learn sound effects
  learnReadAloud: false, // Learn reads each question aloud as it appears
  flashFirst: "term", // which side flashcards show first
  dailyNew: 20, // new cards per day in spaced repetition
  flexible: true, // forgive accents and small typos
  commaAnswers: false, // new sets accept each comma-separated answer on its own
  cardAutocorrect: false, // browser spell check, autocorrect and capitals in card fields
  smartGrading: true, // AI accepts answers with the same meaning
  explain: true, // "Explain this" after a wrong answer
  smartChoices: true, // embeddings pick look-alike wrong answers
  suggestions: true, // AI definition suggestions in the editor
  meaningSearch: true, // search by meaning with embeddings
  autoSentences: true, // language sets get example sentences by default
  freshSentences: false, // default for "new sentences every study session"
};
const KEY = "quizmax-prefs";
// theme and voice keep their original keys so the boot script and older
// code keep working.
const legacy = { theme: "quizmax-theme", voice: "quizmax-voice" };

function load() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    for (const [k, key] of Object.entries(legacy)) {
      const v = localStorage.getItem(key);
      if (v !== null) saved[k] = v;
    }
  } catch {}
  return { ...prefDefaults, ...saved };
}
let current = typeof localStorage === "undefined" ? { ...prefDefaults } : load();

export const pref = (name) => current[name];
export const allPrefs = () => current;

export function setPref(name, value) {
  current = { ...current, [name]: value };
  try {
    const { theme, voice, ...rest } = current;
    localStorage.setItem(KEY, JSON.stringify(rest));
    for (const [k, key] of Object.entries(legacy))
      if (current[k] === prefDefaults[k]) localStorage.removeItem(key);
      else localStorage.setItem(key, current[k]);
  } catch {}
  applyMotion();
  globalThis.dispatchEvent?.(new CustomEvent("quizmax-prefs", { detail: { name, value } }));
}
export function resetPrefs() {
  for (const k of Object.keys(prefDefaults)) setPref(k, prefDefaults[k]);
}

export function usePrefs() {
  const [prefs, setPrefs] = useState(current);
  useEffect(() => {
    const update = () => setPrefs(current);
    addEventListener("quizmax-prefs", update);
    // Another tab changed them.
    const storage = (e) => {
      if (e.key === KEY || Object.values(legacy).includes(e.key)) {
        current = load();
        update();
      }
    };
    addEventListener("storage", storage);
    return () => {
      removeEventListener("quizmax-prefs", update);
      removeEventListener("storage", storage);
    };
  }, []);
  return [prefs, setPref];
}

// Reduced motion: the system setting or the Settings page.
export const reducedMotion = () =>
  current.motion === "reduced" ||
  !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
function applyMotion() {
  if (typeof document !== "undefined")
    document.documentElement.dataset.motion = current.motion === "reduced" ? "reduced" : "full";
}
applyMotion();
