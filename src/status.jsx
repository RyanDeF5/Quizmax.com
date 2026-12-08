import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon, Popover } from "./ui.jsx";
import { go } from "./core.js";
import { usePrefs } from "./prefs.js";
import { estimateSeconds, formatSeconds, recentJobs, useJobs } from "./jobs.js";

// The status pill beside the search field, inspired by the iPhone's Dynamic
// Island. By default it shows this month's ElevenLabs usage; while the AI
// works it morphs to show the job, time left and a progress ring, then
// briefly says it is done. Clicking it opens a dropdown with every running
// process, recently finished ones and the full voice usage. It follows the
// theme: white in light mode, black in dark mode. Settings → Appearance can
// hide it.

const percent = (done, total) => (total > 0 ? Math.round((Math.min(done, total) / total) * 100) : 0);
const usageTone = (share) => (share > 0.9 ? "bad" : share > 0.75 ? "warn" : "good");
const compactNumber = (n) =>
  n >= 10000 ? (n / 1000).toFixed(n >= 100000 ? 0 : 1).replace(/\.0$/, "") + "k" : n.toLocaleString();
function ago(at) {
  const s = Math.round((Date.now() - at) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  return m < 60 ? m + " min ago" : Math.round(m / 60) + " h ago";
}

function Ring({ value, size = 18, stroke = 2.5, tone = "ai", spin = false }) {
  const r = (size - stroke) / 2,
    c = 2 * Math.PI * r;
  return (
    <span className={"pill-ring " + tone + (spin ? " spin" : "")} style={{ width: size, height: size }} aria-hidden="true">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle className="track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" />
        <circle
          className="fill"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={spin ? c * 0.72 : c * (1 - Math.max(0.03, Math.min(1, value)))}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
    </span>
  );
}

// Four soft bars that rise and fall while a voice is reading.
const Wave = () => (
  <span className="pill-wave" aria-hidden="true">
    <i />
    <i />
    <i />
    <i />
  </span>
);

// Voice usage and whether something is being read aloud right now.
function useVoice() {
  const [voice, setVoice] = useState(null),
    [speaking, setSpeaking] = useState(false);
  useEffect(() => {
    let later, quiet;
    async function refresh() {
      if (location.protocol === "file:") return;
      try {
        const r = await fetch("/api/tts/status");
        if (r.ok) setVoice(await r.json());
      } catch {}
    }
    refresh();
    const every = setInterval(refresh, 60000);
    const played = () => {
      clearTimeout(later);
      later = setTimeout(refresh, 1500);
    };
    // A short gap between two clips should not make the pill blink.
    const onSpeech = (e) => {
      clearTimeout(quiet);
      if (e.detail.speaking) setSpeaking(true);
      else quiet = setTimeout(() => setSpeaking(false), 700);
    };
    addEventListener("quizmax-tts", played);
    addEventListener("quizmax-settings", refresh);
    addEventListener("quizmax-speech", onSpeech);
    return () => {
      clearInterval(every);
      clearTimeout(later);
      clearTimeout(quiet);
      removeEventListener("quizmax-tts", played);
      removeEventListener("quizmax-settings", refresh);
      removeEventListener("quizmax-speech", onSpeech);
    };
  }, []);
  return { voice, speaking };
}

export function StatusPill() {
  const [prefs] = usePrefs(),
    jobs = useJobs(),
    { voice, speaking } = useVoice(),
    [finished, setFinished] = useState(null),
    [width, setWidth] = useState(null),
    inner = useRef(),
    last = useRef(null);

  const total = jobs.reduce((n, j) => n + j.total, 0),
    done = jobs.reduce((n, j) => n + Math.min(j.done, j.total), 0),
    working = jobs.length > 0 && total > done;

  // Say "done" for a moment when the AI finishes.
  useEffect(() => {
    if (working) {
      last.current = { total };
      setFinished(null);
    } else if (last.current) {
      const count = last.current.total;
      last.current = null;
      setFinished({ total: count });
      const t = setTimeout(() => setFinished(null), 2600);
      return () => clearTimeout(t);
    }
  }, [working, total]);

  const usage = voice?.configured ? voice.usage : null,
    share = usage?.limit ? usage.used / usage.limit : 0,
    state = working ? "job" : finished ? "done" : "usage";

  // Measure the content so the pill can morph smoothly between states.
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const measure = () => setWidth(el.offsetWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [state, prefs.statusBar]);

  if (!prefs.statusBar) return null;

  const first = jobs[0],
    left = working ? estimateSeconds(total - done, first?.parallel || 3) : 0,
    pending = working && done === 0 && total <= 1;

  let content, label;
  if (state === "job") {
    label = (first?.label || "AI working") + ", " + (pending ? "starting" : percent(done, total) + "% done");
    content = (
      <>
        <span className="pill-mark">
          <Icon name="spark" size={11} />
        </span>
        <span className="pill-text">
          {first?.label || "AI working"}
          {jobs.length > 1 && <small> +{jobs.length - 1}</small>}
        </span>
        {!pending && <span className="pill-time">{formatSeconds(left)}</span>}
        <Ring value={done / Math.max(1, total)} spin={pending} />
      </>
    );
  } else if (state === "done") {
    label = "AI work finished";
    content = (
      <>
        <span className="pill-check">
          <Icon name="check" size={11} />
        </span>
        <span className="pill-text pill-good">{finished.total > 1 ? finished.total + " done" : "Done"}</span>
      </>
    );
  } else if (usage) {
    label =
      "ElevenLabs usage: " +
      usage.used.toLocaleString() +
      (usage.limit ? " of " + usage.limit.toLocaleString() + " characters" : " characters");
    content = (
      <>
        {speaking ? (
          <Wave />
        ) : (
          <span className="pill-icon">
            <Icon name="volume" size={14} />
          </span>
        )}
        <span className="pill-text">
          {compactNumber(usage.used)}
          {usage.limit > 0 && <small> / {compactNumber(usage.limit)}</small>}
        </span>
        {usage.limit > 0 && <Ring value={share} tone={usageTone(share)} />}
      </>
    );
  } else {
    label = "Voices and AI activity";
    content = (
      <>
        {speaking ? (
          <Wave />
        ) : (
          <span className="pill-icon">
            <Icon name="volume" size={14} />
          </span>
        )}
        <span className="pill-text pill-muted">{voice && !voice.configured ? "Voices" : "Activity"}</span>
      </>
    );
  }

  const history = recentJobs();
  return (
    <Popover
      label="Activity"
      className="status-pop"
      align="end"
      trigger={
        <button
          type="button"
          className={"status-pill " + state}
          style={width ? { width } : undefined}
          aria-label={label}
          title={label}
        >
          <span ref={inner} className="pill-inner" key={state}>
            {content}
          </span>
        </button>
      }
    >
      <div className="status-panel">
        <section>
          <h3>
            <span className="pill-mark">
              <Icon name="spark" size={11} />
            </span>
            AI on your server
          </h3>
          {jobs.length ? (
            jobs.map((j) => {
              const p = percent(j.done, j.total),
                starting = j.done === 0 && j.total <= 1;
              return (
                <div className="status-job" key={j.id}>
                  <div className="status-job-head">
                    <b>{j.label}</b>
                    <span>{starting ? "Starting" : p + "%"}</span>
                  </div>
                  <div className={"status-bar" + (starting ? " pending" : "")}>
                    <i style={starting ? undefined : { width: Math.max(3, p) + "%" }} />
                  </div>
                  {(!starting || j.cancel) && (
                    <div className="status-job-foot">
                      {!starting && (
                        <p>
                          {Math.min(j.done, j.total)} of {j.total} · about{" "}
                          {formatSeconds(estimateSeconds(j.total - j.done, j.parallel || 3))} left
                        </p>
                      )}
                      {j.cancel && (
                        <button type="button" className="status-stop" onClick={j.cancel}>
                          Stop
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <p className="status-empty">Nothing running right now.</p>
          )}
          {history.length > 0 && (
            <ul className="status-recent">
              {history.map((h) => (
                <li key={h.id}>
                  <span className="pill-check small">
                    <Icon name="check" size={10} />
                  </span>
                  <span>{h.label}</span>
                  <small>
                    {h.done < h.total ? "Stopped at " + h.done + " of " + h.total : h.total + " done"} · {ago(h.at)}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h3>
            <span className="pill-icon">
              <Icon name="volume" size={13} />
            </span>
            ElevenLabs voice
            {speaking && <Wave />}
          </h3>
          {usage ? (
            <>
              {usage.limit > 0 && (
                <div className={"status-bar usage " + usageTone(share)}>
                  <i style={{ width: Math.max(2, Math.min(100, share * 100)) + "%" }} />
                </div>
              )}
              <p>
                {usage.used.toLocaleString()}
                {usage.limit > 0 ? " of " + usage.limit.toLocaleString() : ""} characters this month
                {usage.limit > 0 && " · " + Math.round(share * 100) + "%"}
                {!usage.exact && " (estimated)"}
              </p>
              {usage.resetsAt && <p className="status-sub">Resets {new Date(usage.resetsAt).toLocaleDateString()}</p>}
            </>
          ) : (
            <p className="status-empty">
              {voice && !voice.configured ? "Add your ElevenLabs key for natural voices." : "Usage isn’t available right now."}
            </p>
          )}
          <button type="button" className="status-link" onClick={() => go("/settings/voices")}>
            Voice settings <Icon name="right" size={13} />
          </button>
        </section>
      </div>
    </Popover>
  );
}
