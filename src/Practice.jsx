import React, { useEffect, useRef, useState } from "react";
import { useStudy } from "./store.jsx";
import { Button, Icon, Modal, Tool } from "./ui.jsx";
import { generate } from "./material.jsx";
import { go, grade, makeQuestion, shuffle, speak } from "./core.js";
const types = ["Multiple choice", "Written", "True / false", "Matching"];
const defaults = {
  type: "Adaptive",
  reverse: false,
  stars: false,
  flex: true,
  shuffle: false,
  goal: "All terms",
  count: 20,
  minutes: 0,
  types,
};
export default function Practice({ set, mode }) {
  const { get, change, log, recordAnswer, notify } = useStudy(),
    isTest = mode === "test",
    prefKey = set.id + ":" + mode;
  const [opts, settings] = useState(() => ({
      ...defaults,
      count: Math.min(set.cards.length, 20),
      ...get("settings", prefKey),
    })),
    [options, showOptions] = useState(isTest),
    [queue, setQueue] = useState([]),
    [pos, setPos] = useState(0),
    [feedback, answered] = useState(null),
    [input, write] = useState(""),
    [answers, setAnswers] = useState({}),
    [done, finish] = useState(false),
    [stats, setStats] = useState({ correct: 0, total: 0 }),
    [deadline, endAt] = useState(0),
    [left, setLeft] = useState(0),
    [error, setError] = useState(""),
    [modeMenu, setModeMenu] = useState(false);
  const guard = useRef(false),
    current = queue[pos];
  const [checking, setChecking] = useState(false),
    [semantic, setSemantic] = useState([]);
  const activeOptions = useRef(opts);
  const signature = JSON.stringify(
    set.cards.map((c) => [c.id, c.term, c.definition]),
  );
  const title = isTest ? "Test" : "Learn";
  function start(config = opts) {
    let pool = set.cards.filter(
      (c) => !config.stars || get("stars", set.id + ":" + c.id),
    );
    if (config.goal === "Still learning")
      pool = pool.filter(
        (c) => (get("progress", set.id + ":" + c.id)?.streak || 0) < 2,
      );
    if (!pool.length) {
      setError(
        "No terms match those settings. Choose all terms or star a card first.",
      );
      showOptions(true);
      return;
    }
    setError("");
    activeOptions.current = config;
    setSemantic([]);
    change("settings", prefKey, config);
    if (config.shuffle || isTest) pool = shuffle(pool);
    if (config.goal === "Quick review") pool = pool.slice(0, 5);
    if (isTest) {
      if (!config.types.length) {
        setError("Choose at least one question type.");
        return;
      }
      pool = pool.slice(0, Math.max(1, Number(config.count) || 1));
    }
    const qs = pool.map((c, i) =>
      makeQuestion(
        c,
        set.cards,
        isTest
          ? config.types[i % config.types.length]
          : config.type === "Adaptive"
            ? (get("progress", set.id + ":" + c.id)?.streak || 0) > 0
              ? "Written"
              : "Multiple choice"
            : config.type,
        config.reverse,
      ),
    );
    if (isTest) {
      const matching = qs.filter((q) => q.type === "Matching"),
        bank = shuffle([...new Set(matching.map((q) => q.correct))]);
      matching.forEach((q) => (q.bank = bank.length > 1 ? bank : q.choices));
    }
    setQueue(qs);
    setPos(0);
    setStats({ correct: 0, total: 0 });
    answered(null);
    write("");
    setAnswers({});
    finish(false);
    showOptions(false);
    guard.current = false;
    const until =
      isTest && config.minutes > 0 ? Date.now() + config.minutes * 60000 : 0;
    endAt(until);
    setLeft(until ? Math.ceil((until - Date.now()) / 1000) : 0);
  }
  useEffect(() => {
    if (isTest) return;
    const saved = get("sessions", prefKey);
    if (
      saved &&
      saved.signature === signature &&
      JSON.stringify(saved.options) === JSON.stringify(opts)
    ) {
      setQueue(saved.queue);
      setPos(saved.pos);
      setStats(saved.stats);
      answered(saved.feedback);
      guard.current = !!saved.feedback;
    } else start();
  }, []);
  useEffect(() => {
    if (isTest || !queue.length) return;
    change(
      "sessions",
      prefKey,
      done
        ? null
        : {
            signature,
            queue,
            pos,
            stats,
            feedback,
            options: activeOptions.current,
          },
    );
  }, [queue, pos, stats, feedback, done]);
  async function conceptGrades(entries) {
    if (!activeOptions.current.smart || !entries.length) return [];
    try {
      const r = await generate("grade", JSON.stringify(entries));
      return Array.isArray(r?.accepted)
        ? r.accepted.filter((i) => entries.some((e) => e.index === i))
        : [];
    } catch {
      return [];
    }
  }

  function check(q, v) {
    if (q.type === "True / false") return v === String(q.truth);
    return q.accepted.some((a) =>
      grade(
        v ?? "",
        a,
        activeOptions.current.flex && ["Written", "Spell"].includes(q.type),
      ),
    );
  }
  async function choose(v) {
    if (guard.current || feedback || !current) return;
    guard.current = true;
    let right = check(current, v);
    if (
      !right &&
      current.type === "Written" &&
      v.trim() &&
      activeOptions.current.smart
    ) {
      setChecking(true);
      right = (
        await conceptGrades([
          {
            index: 0,
            prompt: current.prompt,
            expected: current.accepted,
            submitted: v,
          },
        ])
      ).includes(0);
      setChecking(false);
    }
    recordAnswer(set.id, current.card.id, right);
    answered({ v, right });
    setStats((s) => ({
      correct: s.correct + Number(right),
      total: s.total + 1,
    }));
    if (
      !right ||
      (!isTest &&
        opts.type === "Adaptive" &&
        current.type === "Multiple choice")
    ) {
      const nextType = right ? "Written" : current.type;
      setQueue((q) => [
        ...q,
        makeQuestion(current.card, set.cards, nextType, opts.reverse),
      ]);
    }
  }
  function next() {
    if (!feedback) return;
    if (pos + 1 >= queue.length) {
      finish(true);
      log(
        set.id,
        "Learn",
        stats.correct + " of " + stats.total + " attempts correct",
      );
    } else {
      setPos(pos + 1);
      answered(null);
      write("");
      guard.current = false;
    }
  }
  async function submit() {
    if (done || guard.current || !queue.length) return;
    guard.current = true;
    setChecking(true);
    const accepted = await conceptGrades(
      queue.flatMap((q, i) =>
        q.type === "Written" && answers[i]?.trim() && !check(q, answers[i])
          ? [
              {
                index: i,
                prompt: q.prompt,
                expected: q.accepted,
                submitted: answers[i],
              },
            ]
          : [],
      ),
    );
    setSemantic(accepted);
    setChecking(false);
    let correct = 0;
    for (let i = 0; i < queue.length; i++) {
      const ok = accepted.includes(i) || check(queue[i], answers[i]);
      if (ok) correct++;
      recordAnswer(set.id, queue[i].card.id, ok);
    }
    setStats({ correct, total: queue.length });
    finish(true);
    endAt(0);
    log(set.id, "Test", correct + " / " + queue.length + " correct");
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    if (!deadline || done) return;
    const tick = () => {
      const n = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setLeft(n);
      if (n === 0) submit();
    };
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [deadline, done, answers, queue]);
  useEffect(() => {
    if (!current || isTest || options || done) return;
    if (current.type === "Spell") speak(current.correct);
  }, [pos, current?.card.id, options, done]);
  useEffect(() => {
    function key(e) {
      if (
        options ||
        done ||
        isTest ||
        !current ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.repeat
      )
        return;
      if (feedback && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        next();
      } else if (
        !feedback &&
        current.type === "Multiple choice" &&
        /^[1-4]$/.test(e.key) &&
        current.choices[+e.key - 1]
      ) {
        e.preventDefault();
        choose(current.choices[+e.key - 1]);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function setOpt(k, v) {
    settings((o) => ({ ...o, [k]: v }));
  }
  function audio(q) {
    if (q.card.audio && !q.reverse && q.type === "Spell")
      new Audio(q.card.audio)
        .play()
        .catch(() => notify("Audio playback failed."));
    else if (!speak(q.type === "Spell" ? q.correct : q.prompt))
      notify("Speech is unavailable in this browser.");
  }
  return (
    <div className="practice">
      <header className="practice-head">
        <div className="relative">
          <Button
            icon={isTest ? "test" : "target"}
            onClick={() => setModeMenu(!modeMenu)}
          >
            {title}
            <Icon name="down" size={15} />
          </Button>
          {modeMenu && (
            <div className="popup">
              {["set", "learn", "test", "match"].map((p, i) => (
                <button key={p} onClick={() => go("/" + p + "/" + set.id)}>
                  {["Flashcards", "Learn", "Test", "Match"][i]}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="row">
          <span className="unlimited">Unlimited</span>
          <Tool
            icon="settings"
            label="Study options"
            onClick={() => showOptions(true)}
          />
          <Tool
            icon="close"
            label="Return to set"
            onClick={() => go("/set/" + set.id)}
          />
        </div>
      </header>
      <main className="practice-body">
        {done ? (
          <section className="panel results">
            <span className="section-symbol">
              <Icon name="success" />
            </span>
            <h1>{isTest ? "Your test results" : "Study session complete"}</h1>
            <div className="score">
              {Math.round((stats.correct / Math.max(stats.total, 1)) * 100)}%
            </div>
            <p>
              {stats.correct} correct out of {stats.total}{" "}
              {isTest ? "questions" : "attempts"}
            </p>
            <div className="row wrap">
              <Button kind="primary" onClick={() => start()}>
                Study again
              </Button>
              <Button onClick={() => go("/set/" + set.id)}>
                Return to set
              </Button>
              {isTest && <Button onClick={() => print()}>Print results</Button>}
            </div>
            {isTest &&
              queue.map((q, i) => (
                <div
                  className={
                    "result-row " +
                    (semantic.includes(i) || check(q, answers[i])
                      ? "good"
                      : "bad")
                  }
                  key={i}
                >
                  <Icon
                    name={
                      semantic.includes(i) || check(q, answers[i])
                        ? "check"
                        : "close"
                    }
                  />
                  <div>
                    <b>{q.prompt}</b>
                    {q.type === "True / false" && <p>{q.displayed}</p>}
                    <p>Your answer · {answers[i] || "Unanswered"}</p>
                    {!semantic.includes(i) && !check(q, answers[i]) && (
                      <p>
                        Correct answer ·{" "}
                        {q.type === "True / false"
                          ? String(q.truth)
                          : q.correct}
                      </p>
                    )}
                  </div>
                </div>
              ))}
          </section>
        ) : isTest ? (
          <>
            <div className="row between wrap">
              <div>
                <p className="eyebrow">Practice test</p>
                <h1>{set.title}</h1>
              </div>
              {deadline > 0 && (
                <b>
                  {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}{" "}
                  left
                </b>
              )}
              <Button onClick={() => print()}>Print test</Button>
            </div>
            {queue.map((q, i) => (
              <section key={i} className="test-question panel">
                <p className="eyebrow">
                  {i + 1} of {queue.length} · {q.type}
                </p>
                <h3>{q.prompt}</h3>
                {q.image && (
                  <img className="study-image" src={q.image} alt="Question" />
                )}
                {q.type === "True / false" && <p>{q.displayed}</p>}
                {q.type === "Written" ? (
                  <input
                    aria-label={"Answer " + (i + 1)}
                    value={answers[i] || ""}
                    onChange={(e) =>
                      setAnswers({ ...answers, [i]: e.target.value })
                    }
                    placeholder="Your answer"
                  />
                ) : q.type === "Matching" ? (
                  <select
                    aria-label={"Match " + (i + 1)}
                    value={answers[i] || ""}
                    onChange={(e) =>
                      setAnswers({ ...answers, [i]: e.target.value })
                    }
                  >
                    <option value="">Choose a match</option>
                    {q.bank.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                ) : (
                  <div className="answer-grid">
                    {(q.type === "True / false"
                      ? ["true", "false"]
                      : q.choices
                    ).map((v) => (
                      <button
                        className={
                          "answer " + (answers[i] === v ? "selected" : "")
                        }
                        key={v}
                        onClick={() => setAnswers({ ...answers, [i]: v })}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                )}
              </section>
            ))}
            {queue.length > 0 && (
              <Button kind="primary" disabled={checking} onClick={submit}>
                {checking ? "Grading…" : "Submit test"}
              </Button>
            )}
          </>
        ) : (
          current && (
            <>
              <div className="study-meter">
                <b>{pos + 1}</b>
                <div>
                  <i
                    style={{ width: ((pos + 1) / queue.length) * 100 + "%" }}
                  />
                </div>
                <b>{queue.length}</b>
              </div>
              <section className="question panel">
                <div className="row">
                  <b className="eyebrow">
                    {current.type === "Spell"
                      ? "Listen and spell"
                      : current.reverse
                        ? "Term"
                        : "Definition"}
                  </b>
                  <Tool
                    icon="volume"
                    label="Read prompt aloud"
                    onClick={() => audio(current)}
                  />
                </div>
                <p className="question-prompt">
                  {current.type === "Spell"
                    ? "Type the word you hear."
                    : current.prompt}
                </p>
                {current.image && (
                  <img
                    className="study-image"
                    src={current.image}
                    alt="Question"
                  />
                )}
                <p
                  className={
                    "eyebrow " +
                    (feedback
                      ? feedback.right
                        ? "good-text"
                        : "bad-text"
                      : "")
                  }
                >
                  {feedback
                    ? feedback.right
                      ? "That’s correct!"
                      : "No sweat, you’re still learning!"
                    : current.type === "Multiple choice"
                      ? "Choose an answer"
                      : "Your answer"}
                </p>
                {current.type === "Multiple choice" ? (
                  <div className="answer-grid">
                    {current.choices.map((v, i) => (
                      <button
                        className={
                          "answer " +
                          (feedback
                            ? v === current.correct
                              ? "correct"
                              : v === feedback.v
                                ? "incorrect"
                                : "dim"
                            : "")
                        }
                        key={v}
                        disabled={!!feedback && v !== current.correct}
                        onClick={() => (feedback ? next() : choose(v))}
                      >
                        <span>
                          {feedback && v === current.correct ? (
                            <Icon name="check" />
                          ) : feedback && v === feedback.v ? (
                            <Icon name="close" />
                          ) : (
                            i + 1
                          )}
                        </span>
                        {v}
                      </button>
                    ))}
                  </div>
                ) : (
                  <form
                    className="row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!feedback) choose(input);
                    }}
                  >
                    <input
                      aria-label="Your answer"
                      value={input}
                      onChange={(e) => write(e.target.value)}
                      disabled={!!feedback}
                      autoComplete="off"
                      autoFocus
                    />
                    <Button
                      kind="primary"
                      disabled={checking || !input.trim() || !!feedback}
                    >
                      {checking ? "Checking…" : "Check"}
                    </Button>
                  </form>
                )}
                {feedback &&
                  !feedback.right &&
                  current.type !== "Multiple choice" && (
                    <p>
                      Correct answer · <strong>{current.correct}</strong>
                    </p>
                  )}
                <div className="row end">
                  <Button
                    kind="text"
                    disabled={!!feedback}
                    onClick={() => choose("")}
                  >
                    Don’t know?
                  </Button>
                </div>
              </section>
            </>
          )
        )}
      </main>
      {feedback && !done && !options && (
        <footer className="continue">
          <span>Press Enter or Space to continue</span>
          <Button kind="primary" onClick={next}>
            Continue
          </Button>
        </footer>
      )}
      {options && (
        <Modal
          title={isTest ? "Set up your test" : "Learning options"}
          close={() => {
            if (!queue.length) go("/set/" + set.id);
            else {
              settings(activeOptions.current);
              showOptions(false);
            }
          }}
        >
          <p>
            {set.title} · {set.cards.length} terms
          </p>
          <div className="stack">
            {!isTest && (
              <>
                <label className="form-label">
                  Study goal
                  <select
                    value={opts.goal}
                    onChange={(e) => setOpt("goal", e.target.value)}
                  >
                    {["All terms", "Quick review", "Still learning"].map(
                      (v) => (
                        <option key={v}>{v}</option>
                      ),
                    )}
                  </select>
                </label>
                <label className="form-label">
                  Question type
                  <select
                    value={opts.type}
                    onChange={(e) => setOpt("type", e.target.value)}
                  >
                    {["Adaptive", "Multiple choice", "Written", "Spell"].map(
                      (v) => (
                        <option key={v}>{v}</option>
                      ),
                    )}
                  </select>
                </label>
              </>
            )}
            {isTest && (
              <>
                <div className="split">
                  <label className="form-label">
                    Questions
                    <input
                      type="number"
                      min="1"
                      max={set.cards.length}
                      value={opts.count}
                      onChange={(e) => setOpt("count", e.target.value)}
                    />
                  </label>
                  <label className="form-label">
                    Timer in minutes
                    <input
                      type="number"
                      min="0"
                      max="600"
                      value={opts.minutes}
                      onChange={(e) =>
                        setOpt(
                          "minutes",
                          Math.max(0, Math.min(600, +e.target.value)),
                        )
                      }
                    />
                  </label>
                </div>
                {types.map((t) => (
                  <label className="check-label" key={t}>
                    <input
                      type="checkbox"
                      checked={opts.types.includes(t)}
                      onChange={(e) =>
                        setOpt(
                          "types",
                          e.target.checked
                            ? [...opts.types, t]
                            : opts.types.filter((x) => x !== t),
                        )
                      }
                    />
                    {t}
                  </label>
                ))}
              </>
            )}
            {[
              ["reverse", "Answer with definitions"],
              ["stars", "Only starred terms"],
              ["flex", "Flexible spelling and accents"],
              ["smart", "Grade by meaning (configured AI model)"],
              ...(!isTest ? [["shuffle", "Shuffle terms"]] : []),
            ].map(([k, label]) => (
              <label className="check-label" key={k}>
                <input
                  type="checkbox"
                  checked={!!opts[k]}
                  onChange={(e) => setOpt(k, e.target.checked)}
                />
                {label}
              </label>
            ))}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <Button kind="primary" onClick={() => start()}>
              {isTest ? "Start test" : "Start learning"}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
