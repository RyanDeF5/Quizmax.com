import React, { useEffect, useRef, useState } from "react";
import { useStudy } from "./store.jsx";
import { Button, Confirm, Icon, Segmented, Switch } from "./ui.jsx";
import { go, speak } from "./core.js";
import { aiStatus } from "./ai.js";
import { resetPrefs, usePrefs } from "./prefs.js";
import { prompts as builtInPrompts } from "./prompts.js";

// Settings page. Browser preferences (prefs.js) save as soon as they change;
// server settings (AI server, voice model, API keys) save through
// /api/settings, where keys are encrypted and never sent back.
export const sections = [
  ["appearance", "sun", "Appearance"],
  ["voices", "volume", "Voices & audio"],
  ["ai", "spark", "AI"],
  ["prompts", "text", "AI prompts"],
  ["create", "edit", "Creating sets"],
  ["study", "target", "Study"],
  ["data", "library", "Library & data"],
  ["about", "help", "About"],
];
const voiceModels = [
  ["", "Default (Flash v2.5)"],
  ["eleven_flash_v2_5", "Flash v2.5 · fastest, half the credits, pins the language"],
  ["eleven_turbo_v2_5", "Turbo v2.5 · fast, pins the language"],
  ["eleven_multilingual_v2", "Multilingual v2 · most natural, full credits"],
  ["eleven_v3", "Eleven v3 · most expressive, full credits"],
];
// Every AI task, in the order shown on the AI prompts card.
const promptInfo = [
  ["sentences", "Example sentences", "Sentences on flashcards, Learn and Test for regular sets."],
  ["sentencesLanguage", "Language-set sentences", "Easy sentences in the term’s language plus a translation."],
  ["grade", "Smart grading", "Decides whether a typed answer means the same as the right one."],
  ["explain", "Explain mistakes", "The “Explain this” tutor after a wrong answer."],
  ["define", "Definition suggestions", "Suggested definitions in the editor."],
  ["planSet", "Plan a set with AI", "Decides the title, languages and which terms (and how many) a new set needs."],
  ["createSet", "Write planned cards", "Writes the definitions for the terms the plan chose."],
  ["reviseSet", "Edit cards with AI", "Changes existing cards when you ask, like “make the definitions shorter”."],
  ["cards", "Cards from notes", "Creates flashcards from pasted notes or documents."],
  ["guide", "Study guides", "Writes study guides from your material."],
  ["practice", "Practice tests", "Writes exam-style questions with wrong answers."],
  ["podcast", "Podcasts", "Writes the two-host study podcast script."],
  ["ask", "Ask about material", "Answers questions using your study material."],
];
const size = (b) =>
  b > 1e6 ? (b / 1e6).toFixed(1) + " MB" : b > 1e3 ? Math.round(b / 1e3) + " KB" : b + " bytes";

function Row({ title, desc, children, stack = false }) {
  return (
    <div className={"setting-row" + (stack ? " stack-row" : "")}>
      <div className="setting-text">
        <strong>{title}</strong>
        {desc && <p>{desc}</p>}
      </div>
      <div className="setting-control">{children}</div>
    </div>
  );
}
function Card({ id, icon, title, intro, children }) {
  return (
    <section className="settings-card" id={"settings-" + id} data-section={id}>
      <header>
        <span className="settings-icon">
          <Icon name={icon} />
        </span>
        <div>
          <h2>{title}</h2>
          {intro && <p>{intro}</p>}
        </div>
      </header>
      {children}
    </section>
  );
}

export default function Settings({ section, back }) {
  const { notify, backup, restore, sync } = useStudy(),
    [prefs, setPref] = usePrefs(),
    [server, setServer] = useState(null),
    [voice, setVoice] = useState(null),
    [ai, setAi] = useState(null),
    [active, setActive] = useState(section || "appearance"),
    [confirmReset, setConfirmReset] = useState(false),
    restoreRef = useRef();
  const local = server && !server.unavailable;

  async function loadServer() {
    try {
      const r = await fetch("/api/settings");
      if (!r.ok || !r.headers.get("content-type")?.includes("json")) throw Error();
      setServer(await r.json());
    } catch {
      setServer({ unavailable: true });
    }
  }
  // Status, then a real one-word clip ("Ready.") so "Connected" means voices
  // actually play. The clip is cached, so the check is free after the first.
  async function loadVoice() {
    let status = null;
    try {
      const r = await fetch("/api/tts/status");
      status = r.ok ? await r.json() : null;
    } catch {}
    if (status?.configured && !status.error) {
      try {
        const r = await fetch("/api/tts?" + new URLSearchParams({ text: "Ready.", lang: "en-US" }));
        if (!r.ok) status.error = (await r.json().catch(() => ({}))).error || "Voices aren’t playing.";
      } catch {
        status.error = "Quizmax couldn’t reach ElevenLabs.";
      }
    }
    setVoice(status);
  }
  const loadAi = () => aiStatus(true).then(setAi);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    Promise.all([loadServer(), loadVoice(), loadAi()]).finally(() => setLoaded(true));
  }, []);
  // Jump to /settings/<section> once the page has its final height.
  useEffect(() => {
    if (loaded && section)
      document.getElementById("settings-" + section)?.scrollIntoView({ block: "start" });
  }, [loaded, section]);
  // Jump to /settings/<section>; highlight the section in view.
  useEffect(() => {
    // The section whose heading has passed under the header is active; at
    // the very bottom, the last section.
    const track = () => {
      const cards = [...document.querySelectorAll(".settings-card")];
      if (!cards.length) return;
      let current = cards[0];
      for (const c of cards) if (c.getBoundingClientRect().top <= 140) current = c;
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) current = cards[cards.length - 1];
      setActive(current.dataset.section);
    };
    const t = setTimeout(track, 50);
    addEventListener("scroll", track, { passive: true });
    return () => {
      clearTimeout(t);
      removeEventListener("scroll", track);
    };
  }, [section]);

  async function save(patch, done) {
    try {
      const r = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error);
      setServer(data);
      dispatchEvent(new CustomEvent("quizmax-settings"));
      if (done) notify(done);
      await Promise.all([loadVoice(), loadAi()]);
      return true;
    } catch (e) {
      notify(e.message || "Settings couldn’t be saved.");
      return false;
    }
  }

  // Play a sample straight from ElevenLabs and say exactly what went wrong.
  async function preview(voiceId, text) {
    try {
      const r = await fetch(
        "/api/tts?" + new URLSearchParams({ text, lang: "en-US", voice: voiceId, rate: String(prefs.voiceRate) }),
      );
      if (!r.ok) throw Error((await r.json().catch(() => ({}))).error || "The voice couldn’t play.");
      const audio = new Audio(URL.createObjectURL(await r.blob()));
      await audio.play();
      dispatchEvent(new CustomEvent("quizmax-tts"));
    } catch (e) {
      notify(e.message);
    }
  }
  return (
    <main className="settings library page">
      <div className="settings-head">
        {back && (
          <button type="button" className="settings-back" onClick={() => go(back)}>
            <Icon name="prev" size={16} />
            Back to your set
          </button>
        )}
        <h1>Settings</h1>
        <p className="muted">Changes save automatically.</p>
      </div>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {sections.map(([id, icon, label]) => (
            <button
              key={id}
              className={active === id ? "on" : ""}
              onClick={() => {
                setActive(id);
                document.getElementById("settings-" + id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                history.replaceState(null, "", "#/settings/" + id);
              }}
            >
              <Icon name={icon} size={18} />
              {label}
            </button>
          ))}
        </nav>
        <div className="settings-body">
          <Card id="appearance" icon="sun" title="Appearance">
            <Row title="Theme" desc="System follows your Mac’s light or dark setting.">
              <Segmented
                label="Theme"
                value={prefs.theme}
                onChange={(v) => setPref("theme", v)}
                options={[
                  ["system", "System"],
                  ["light", "Light"],
                  ["dark", "Dark"],
                ]}
              />
            </Row>
            <Row title="Animations" desc="Reduced turns off card flips, confetti and other motion.">
              <Segmented
                label="Animations"
                value={prefs.motion}
                onChange={(v) => setPref("motion", v)}
                options={[
                  ["full", "Full"],
                  ["reduced", "Reduced"],
                ]}
              />
            </Row>
            <Row title="Left menu" desc="Show the full menu with labels. The ☰ button beside the Q does the same.">
              <Switch label="Left menu" checked={prefs.sidebar} onChange={(v) => setPref("sidebar", v)} />
            </Row>
            <Row title="Status pill" desc="The pill beside the search field: ElevenLabs usage by default, and AI work with time left while it runs. Click it to see every process.">
              <Switch label="Status pill" checked={prefs.statusBar} onChange={(v) => setPref("statusBar", v)} />
            </Row>
          </Card>

          <Card
            id="voices"
            icon="volume"
            title="Voices & audio"
            intro="Quizmax reads cards with ElevenLabs voices, the same as your Greek dictionary. Without a key it uses your browser’s voice."
          >
            {server?.unavailable ? (
              <p className="setting-note">Voice settings are available when Quizmax runs on your computer (npm run restart).</p>
            ) : (
              <ApiKey
                status={server?.secrets?.elevenlabs}
                store={server?.store}
                voice={voice}
                onSave={(key) => save({ secrets: { elevenlabs: key } }, "ElevenLabs key saved and encrypted.")}
                onRemove={() => save({ secrets: { elevenlabs: null } }, "ElevenLabs key removed.")}
              />
            )}
            {voice?.permissionNote && <p className="setting-note muted">{voice.permissionNote}</p>}
            {local && voice?.configured && !voice?.usage?.exact && (
              <Row title="Monthly character limit" desc="Your ElevenLabs plan’s monthly characters, for the usage bar. Free is 10,000; Starter 30,000; Creator 100,000.">
                <input
                  type="number"
                  min="1"
                  className="number-input wide"
                  aria-label="Monthly character limit"
                  placeholder="10000"
                  defaultValue={server.voice.monthlyLimit}
                  onBlur={(e) =>
                    e.target.value !== server.voice.monthlyLimit &&
                    save({ voice: { monthlyLimit: e.target.value } }, "Monthly limit saved.")
                  }
                />
              </Row>
            )}
            {voice?.usage?.limit > 0 && (
              <Row title="Monthly characters" desc={voice.usage.tier ? "Plan: " + voice.usage.tier : null} stack>
                <div className="voice-usage">
                  <div className="row between">
                    <small>
                      {voice.usage.used.toLocaleString()} of {voice.usage.limit.toLocaleString()} used
                    </small>
                    {voice.usage.resetsAt && (
                      <small className="muted">Resets {new Date(voice.usage.resetsAt).toLocaleDateString()}</small>
                    )}
                  </div>
                  <div className="mastery-track">
                    <i
                      className={voice.usage.used / voice.usage.limit > 0.9 ? "danger" : ""}
                      style={{ width: Math.min(100, (voice.usage.used / voice.usage.limit) * 100) + "%" }}
                    />
                  </div>
                </div>
              </Row>
            )}
            <Row title="Voice" desc="Choose who reads your cards. Press play to hear them." stack>
              <div className="voice-grid" role="radiogroup" aria-label="Voice">
                {(voice?.voices || []).map((v) => {
                  const on = (prefs.voice || voice.defaultVoice) === v.id;
                  return (
                    <div key={v.id} className={"voice-card" + (on ? " on" : "")}>
                      <button
                        role="radio"
                        aria-checked={on}
                        className="voice-pick"
                        disabled={!voice.configured}
                        onClick={() => setPref("voice", v.id === voice.defaultVoice ? "" : v.id)}
                      >
                        <span className="voice-avatar">{v.name[0]}</span>
                        <span>
                          {v.name}
                          <small>{v.desc}</small>
                        </span>
                      </button>
                      <button
                        className="tool"
                        aria-label={"Preview " + v.name}
                        title={voice.configured ? "Preview " + v.name : "Add your ElevenLabs key first"}
                        disabled={!voice.configured}
                        onClick={() => preview(v.id, "Hi! I’m " + v.name + ", and I’ll read your flashcards out loud.")}
                      >
                        <Icon name="play" />
                      </button>
                    </div>
                  );
                })}
                <div className={"voice-card" + (prefs.voice === "browser" ? " on" : "")}>
                  <button
                    role="radio"
                    aria-checked={prefs.voice === "browser"}
                    className="voice-pick"
                    onClick={() => setPref("voice", prefs.voice === "browser" ? "" : "browser")}
                  >
                    <span className="voice-avatar alt">
                      <Icon name="volume" size={16} />
                    </span>
                    <span>
                      Browser voice
                      <small>Free and offline</small>
                    </span>
                  </button>
                  <button
                    className="tool"
                    aria-label="Preview browser voice"
                    onClick={() => speak("Hi! I’ll read your flashcards out loud.", { voice: "browser", lang: "en-US" })}
                  >
                    <Icon name="play" />
                  </button>
                </div>
              </div>
            </Row>
            {local && (
              <Row title="Voice model" desc="Flash keeps each card’s language, so short words get the right accent.">
                <select
                  value={server.voice.model}
                  onChange={(e) => save({ voice: { model: e.target.value } }, "Voice model saved.")}
                >
                  {voiceModels.map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </Row>
            )}
            <Row title="Speaking speed" desc={Number(prefs.voiceRate).toFixed(2).replace(/0$/, "") + "×"}>
              <div className="row">
                <input
                  type="range"
                  min="0.7"
                  max="1.2"
                  step="0.05"
                  aria-label="Speaking speed"
                  value={prefs.voiceRate}
                  onChange={(e) => setPref("voiceRate", Number(e.target.value))}
                />
                <button
                  className="tool"
                  aria-label="Preview speed"
                  onClick={() =>
                    prefs.voice === "browser" || !voice?.configured
                      ? speak("This is how fast I’ll read your cards.", { lang: "en-US" })
                      : preview(prefs.voice || voice.defaultVoice, "This is how fast I’ll read your cards.")
                  }
                >
                  <Icon name="play" />
                </button>
              </div>
            </Row>
            <Row title="Read flashcards aloud" desc="Speak each card automatically when it appears or flips.">
              <Switch label="Read flashcards aloud" checked={prefs.autoplayAudio} onChange={(v) => setPref("autoplayAudio", v)} />
            </Row>
            {local && (
              <Row
                title="Saved voice clips"
                desc={
                  server.cache?.clips
                    ? server.cache.clips + " clips · " + size(server.cache.bytes) + ". Saved clips replay without using credits."
                    : "No clips saved yet."
                }
              >
                <Button
                  disabled={!server.cache?.clips}
                  onClick={async () => {
                    const r = await fetch("/api/tts/cache", { method: "DELETE" });
                    if (r.ok) {
                      setServer({ ...server, cache: await r.json() });
                      notify("Saved voice clips cleared.");
                    }
                  }}
                >
                  Clear
                </Button>
              </Row>
            )}
          </Card>

          <Card
            id="ai"
            icon="spark"
            title="AI"
            intro="Your own model writes example sentences, grades typed answers, explains mistakes and makes cards from notes. Nothing leaves your network."
          >
            {server?.unavailable ? (
              <p className="setting-note">AI settings are available when Quizmax runs on your computer.</p>
            ) : (
              server && <AiServer server={server} ai={ai} onSave={save} />
            )}
            <h3 className="settings-sub">Features</h3>
            {[
              ["smartGrading", "Smart grading", "Accept typed answers that mean the same thing, like “its weight” for Weight."],
              ["explain", "Explain mistakes", "Show “Explain this” after a wrong answer in Learn and Test."],
              ["suggestions", "Definition suggestions", "Suggest definitions when you add a term in the editor."],
              ["smartChoices", "Harder multiple choice", "Pick wrong answers that are close in meaning, so guessing is harder."],
              ["meaningSearch", "Search by meaning", "Also find cards with related meanings, like “car” for “automobile.”"],
              ["autoSentences", "Example sentences for language sets", "When a new set’s two sides use different languages, turn on example sentences with translations."],
              ["freshSentences", "New sentences every session by default", "New language sets start with fresh sentences each time you study."],
            ].map(([k, title, desc]) => (
              <Row key={k} title={title} desc={desc}>
                <Switch label={title} checked={prefs[k]} onChange={(v) => setPref(k, v)} />
              </Row>
            ))}
          </Card>

          <Card
            id="prompts"
            icon="text"
            title="AI prompts"
            intro="The instructions Quizmax gives your AI model for each feature. Edit any of them; Reset brings back the built-in version."
          >
            {server?.unavailable ? (
              <p className="setting-note">Prompts can be edited when Quizmax runs on your computer.</p>
            ) : (
              server &&
              promptInfo.map(([task, title, desc]) => (
                <PromptEditor
                  key={task}
                  task={task}
                  title={title}
                  desc={desc}
                  custom={server.prompts?.[task]}
                  onSave={(text) =>
                    save(
                      { prompts: { [task]: text === builtInPrompts[task] ? "" : text } },
                      text === builtInPrompts[task] ? title + " prompt reset." : title + " prompt saved.",
                    )
                  }
                />
              ))
            )}
          </Card>

          <Card id="create" icon="edit" title="Creating sets">
            <Row
              title="Autocorrect while typing cards"
              desc="Lets your browser fix spelling and capitals in terms, definitions and notes. Off keeps exactly what you type, which is best for other languages and names."
            >
              <Switch
                label="Autocorrect while typing cards"
                checked={prefs.cardAutocorrect}
                onChange={(v) => setPref("cardAutocorrect", v)}
              />
            </Row>
            <Row
              title="Comma answers in new sets"
              desc="New sets start with Comma answers on: each part of “big, large” counts as a correct answer by itself. Each set can change it on its Create or Edit page."
            >
              <Switch
                label="Comma answers in new sets"
                checked={prefs.commaAnswers}
                onChange={(v) => setPref("commaAnswers", v)}
              />
            </Row>
          </Card>

          <Card id="study" icon="target" title="Study">
            <Row title="Flashcards start with" desc="Which side you see first. Each set can still change it.">
              <Segmented
                label="Flashcards start with"
                value={prefs.flashFirst}
                onChange={(v) => setPref("flashFirst", v)}
                options={[
                  ["term", "Term"],
                  ["definition", "Definition"],
                ]}
              />
            </Row>
            <Row title="New cards per day" desc="For spaced repetition in Flashcards.">
              <input
                type="number"
                min="1"
                max="500"
                className="number-input"
                aria-label="New cards per day"
                value={prefs.dailyNew}
                onChange={(e) => setPref("dailyNew", Math.max(1, Math.min(500, Number(e.target.value) || 1)))}
              />
            </Row>
            <Row title="Sound effects" desc="Chimes for right answers, streaks and finished rounds in Learn.">
              <Switch label="Sound effects" checked={prefs.sound} onChange={(v) => setPref("sound", v)} />
            </Row>
            <Row title="Read questions aloud in Learn" desc="Speaks each question as it appears, in the voice from Voices. Also a speaker button at the top of Learn.">
              <Switch
                label="Read questions aloud in Learn"
                checked={prefs.learnReadAloud}
                onChange={(v) => setPref("learnReadAloud", v)}
              />
            </Row>
            <Row title="Flexible spelling" desc="Forgive missing accents, capitals and a leading “the” or “a” in typed answers.">
              <Switch label="Flexible spelling" checked={prefs.flexible} onChange={(v) => setPref("flexible", v)} />
            </Row>
          </Card>

          <Card id="data" icon="library" title="Library & data">
            <Row title="Sync" desc={local ? "Saved on this Mac in " + server.dataDir + "." : "Saved in this browser."}>
              <span className="pill">{sync}</span>
            </Row>
            <Row title="Back up your library" desc="Download every set, folder and your progress as one file.">
              <Button icon="download" onClick={backup}>
                Export library
              </Button>
            </Row>
            <Row title="Restore a backup" desc="Merges a backup in. Newer changes are kept.">
              <Button icon="upload" onClick={() => restoreRef.current.click()}>
                Restore
              </Button>
              <input
                hidden
                type="file"
                accept=".json"
                ref={restoreRef}
                onChange={async (e) => {
                  const file = e.target.files[0];
                  e.target.value = "";
                  if (!file) return;
                  try {
                    await restore(file);
                  } catch (x) {
                    notify(x.message);
                  }
                }}
              />
            </Row>
            <Row title="Reset preferences" desc="Put appearance, audio, AI features and study settings back to their defaults. Your sets and keys are untouched.">
              <Button kind="danger" onClick={() => setConfirmReset(true)}>
                Reset
              </Button>
            </Row>
          </Card>

          <Card id="about" icon="help" title="About">
            <Row title="Quizmax" desc="Personal study workspace">
              <span className="pill">Version 1.0</span>
            </Row>
            <Row title="Keyboard shortcuts" stack>
              <dl className="shortcuts">
                <dt>Space</dt>
                <dd>Flip a flashcard</dd>
                <dt>← →</dt>
                <dd>Previous or next card</dd>
                <dt>1–4</dt>
                <dd>Choose an answer in Learn</dd>
                <dt>Enter</dt>
                <dd>Continue in Learn</dd>
                <dt>⌘ Enter</dt>
                <dd>Add a card in the editor</dd>
              </dl>
            </Row>
          </Card>
        </div>
      </div>
      {confirmReset && (
        <Confirm
          title="Reset preferences?"
          body="Appearance, audio, AI features and study settings go back to their defaults. Your sets, progress and API keys stay as they are."
          action="Reset preferences"
          onConfirm={() => {
            resetPrefs();
            notify("Preferences reset.");
          }}
          close={() => setConfirmReset(false)}
        />
      )}
    </main>
  );
}

// The ElevenLabs key: masked entry, encrypted on save, never shown again.
function ApiKey({ status, store, voice, onSave, onRemove }) {
  const [value, setValue] = useState(""),
    [show, setShow] = useState(false),
    [busy, setBusy] = useState(false),
    [editing, setEditing] = useState(false);
  const saved = status?.set && !editing;
  const state = !status
    ? null
    : voice?.error
      ? ["bad", "Not working"]
      : status.set && voice?.configured
        ? ["good", "Connected · voices play"]
        : status.set
          ? ["warn", "Saved, not yet checked"]
          : ["warn", "No key yet"];
  async function submit(e) {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy(true);
    if (await onSave(value.trim())) {
      setValue("");
      setShow(false);
      setEditing(false);
    }
    setBusy(false);
  }
  return (
    <div className="setting-row stack-row api-key">
      <div className="setting-text">
        <strong>
          ElevenLabs API key{" "}
          {state && <span className={"state-tag " + state[0]}>{state[1]}</span>}
        </strong>
        <p>
          Find it at{" "}
          <a href="https://elevenlabs.io/app/settings/api-keys" target="_blank" rel="noreferrer">
            elevenlabs.io → Profile → API Keys
          </a>
          . It’s encrypted before it’s saved and never shown again.
        </p>
      </div>
      {saved ? (
        <div className="key-saved">
          <Icon name="lock" size={18} />
          <span>
            <code>••••••••••••{status.hint}</code>
            <small>
              {status.source === ".env.local"
                ? "From .env.local. Save it here to keep it encrypted instead."
                : "Encrypted with AES-256" + (store ? " · key in " + store : "")}
            </small>
          </span>
          <Button onClick={() => setEditing(true)}>Replace</Button>
          {status.source === "settings" && (
            <Button kind="danger" onClick={onRemove}>
              Remove
            </Button>
          )}
        </div>
      ) : (
        <form className="key-form" onSubmit={submit}>
          <div className="key-input">
            <input
              type={show ? "text" : "password"}
              autoComplete="off"
              spellCheck="false"
              placeholder="Paste your key (sk_…)"
              aria-label="ElevenLabs API key"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
            <button
              type="button"
              className="tool"
              aria-label={show ? "Hide key" : "Show key"}
              title={show ? "Hide key" : "Show key"}
              onClick={() => setShow(!show)}
            >
              <Icon name={show ? "hide" : "eye"} size={18} />
            </button>
          </div>
          <Button kind="primary" disabled={!value.trim() || busy}>
            {busy ? "Saving…" : "Save key"}
          </Button>
          {editing && (
            <Button type="button" kind="text" onClick={() => (setEditing(false), setValue(""))}>
              Cancel
            </Button>
          )}
          {value.trim() && !value.trim().startsWith("sk_") && (
            <p className="key-error" role="alert">
              <Icon name="help" size={16} /> This looks like the key’s ID. Copy the key itself: it starts with
              sk_ and ElevenLabs shows it only once, when you create or rotate the key.
            </p>
          )}
        </form>
      )}
      {voice?.error && status?.set && (
        <p className="key-error" role="alert">
          <Icon name="help" size={16} /> {voice.error}
        </p>
      )}
    </div>
  );
}

// Model ids without the publisher prefix, for display.
const short = (id = "") => id.split("/").pop();
// AI server address and model pickers, with a connection test.
function AiServer({ server, ai, onSave }) {
  const [url, setUrl] = useState(server.ai.url || server.defaults.aiUrl || ""),
    [models, setModels] = useState(null),
    [testing, setTesting] = useState(false);
  async function test(address = url) {
    setTesting(true);
    try {
      const r = await fetch("/api/ai/models?url=" + encodeURIComponent(address));
      setModels(await r.json());
    } catch {
      setModels({ ok: false, error: "Quizmax couldn’t check that address." });
    }
    setTesting(false);
  }
  useEffect(() => {
    if (url) test(url);
  }, []);
  const chat = server.ai.chatModel,
    embed = server.ai.embedModel;
  return (
    <>
      <Row
        title={
          <>
            AI server{" "}
            {ai && (
              <span className={"state-tag " + (ai.chat ? "good" : "bad")}>
                {ai.chat ? "Connected" : "Offline"}
              </span>
            )}
          </>
        }
        desc="An OpenAI-compatible server such as LM Studio. Use your Mac Studio’s name or address."
        stack
      >
        <form
          className="key-form"
          onSubmit={async (e) => {
            e.preventDefault();
            await test(url);
            onSave({ ai: { url: url.trim() === server.defaults.aiUrl ? "" : url.trim() } }, "AI server saved.");
          }}
        >
          <input
            aria-label="AI server address"
            placeholder="http://localhost:1234/v1"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <Button type="button" disabled={testing || !url.trim()} onClick={() => test()}>
            {testing ? "Testing…" : "Test connection"}
          </Button>
          <Button kind="primary" disabled={!url.trim()}>
            Save
          </Button>
        </form>
        {models && (
          <p className={"setting-note " + (models.ok ? "good-text" : "bad-text")}>
            {models.ok
              ? "Found " + models.chat.length + " chat and " + models.embed.length + " embedding model" + (models.embed.length === 1 ? "" : "s") + "."
              : models.error}
          </p>
        )}
      </Row>
      <Row
        title="Chat model"
        desc={
          <>
            Writes sentences, explanations, cards and grades.
            {ai?.model && <span className="in-use">In use: {short(ai.model)}</span>}
          </>
        }
      >
        <select value={chat} onChange={(e) => onSave({ ai: { chatModel: e.target.value } }, "Chat model saved.")}>
          <option value="">Automatic</option>
          {(models?.chat || []).map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
          {chat && !models?.chat?.includes(chat) && <option value={chat}>{chat}</option>}
        </select>
      </Row>
      <Row
        title="Embedding model"
        desc={
          <>
            Powers search by meaning and harder multiple choice.
            {ai?.embedModel && <span className="in-use">In use: {short(ai.embedModel)}</span>}
          </>
        }
      >
        <select value={embed} onChange={(e) => onSave({ ai: { embedModel: e.target.value } }, "Embedding model saved.")}>
          <option value="">Automatic</option>
          {(models?.embed || []).map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
          {embed && !models?.embed?.includes(embed) && <option value={embed}>{embed}</option>}
        </select>
      </Row>
    </>
  );
}

// One editable AI prompt. Saving the built-in text (or Reset) removes the
// customization so future improvements to the built-in prompt apply.
function PromptEditor({ task, title, desc, custom, onSave }) {
  const original = builtInPrompts[task],
    [text, setText] = useState(custom || original),
    [open, setOpen] = useState(false),
    changed = text !== (custom || original);
  return (
    <div className={"prompt-editor" + (open ? " open" : "")}>
      <button className="prompt-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>
          <strong>
            {title} {custom && <span className="state-tag good">Customized</span>}
          </strong>
          <small>{desc}</small>
        </span>
        <Icon name="down" size={18} className="prompt-caret" />
      </button>
      {open && (
        <div className="prompt-body">
          <textarea
            rows="10"
            spellCheck="false"
            aria-label={title + " prompt"}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <p className="setting-note muted">
            Keep the “Return JSON with …” part so Quizmax can read the answer.
          </p>
          <div className="row end">
            {(custom || text !== original) && (
              <Button
                kind="text"
                onClick={() => {
                  setText(original);
                  if (custom) onSave(original);
                }}
              >
                Reset to built-in
              </Button>
            )}
            <Button kind="primary" disabled={!changed || !text.trim()} onClick={() => onSave(text.trim())}>
              Save prompt
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
