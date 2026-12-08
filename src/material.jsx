import React, { useEffect, useRef, useState } from "react";
import {
  Button,
  Confirm,
  Icon,
  ItemRow,
  LibraryTabs,
  Modal,
  SetList,
  Tool,
} from "./ui.jsx";
import { useStudy } from "./store.jsx";
import {
  fileData,
  fromNotes,
  go,
  id,
  readFileText,
  speak,
  stopSpeaking,
} from "./core.js";
import { prompts } from "./prompts.js";
async function deviceModel(task, text) {
  const model = globalThis.LanguageModel;
  if (!model) return null;
  let session;
  try {
    if ((await model.availability()) !== "available") return null;
    session = await model.create({
      initialPrompts: [{ role: "system", content: prompts[task] }],
    });
    const raw = await session.prompt(text);
    return JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return null;
  } finally {
    session?.destroy();
  }
}
export async function generate(task, text) {
  if (location.protocol === "file:" || !navigator.onLine)
    return deviceModel(task, text);
  const r = await fetch("/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ task, text }),
  });
  if (
    [404, 503, 405].includes(r.status) ||
    !r.headers.get("content-type")?.includes("json")
  )
    return deviceModel(task, text);
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Generation failed. Try again.");
  return data;
}
export function Recorder({
  label = "Record lecture",
  onRecorded,
  onTranscript,
}) {
  const [active, setActive] = useState(false),
    [error, setError] = useState(""),
    rec = useRef(),
    stream = useRef(),
    recognition = useRef(),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      recognition.current?.stop();
      if (rec.current?.state === "recording") rec.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  async function start() {
    try {
      setError("");
      if (!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder)
        throw Error(
          "Recording requires microphone support. You can upload an audio file instead.",
        );
      stream.current = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      if (!alive.current) {
        stream.current.getTracks().forEach((t) => t.stop());
        return;
      }
      const r = new MediaRecorder(stream.current),
        parts = [];
      rec.current = r;
      r.ondataavailable = (e) => parts.push(e.data);
      r.onstop = async () => {
        stream.current?.getTracks().forEach((t) => t.stop());
        if (alive.current) {
          setActive(false);
          onRecorded(await fileData(new Blob(parts, { type: r.mimeType })));
        }
      };
      r.start();
      setActive(true);
      const Speech =
        globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
      if (Speech && onTranscript) {
        try {
          const sr = new Speech();
          recognition.current = sr;
          sr.continuous = true;
          sr.interimResults = false;
          sr.onresult = (e) => {
            let words = "";
            for (let i = e.resultIndex; i < e.results.length; i++)
              if (e.results[i].isFinal)
                words += e.results[i][0].transcript + " ";
            onTranscript(words);
          };
          sr.start();
        } catch {}
      }
    } catch (e) {
      stream.current?.getTracks().forEach((t) => t.stop());
      setError(e.message);
    }
  }
  return (
    <>
      <Button
        icon={active ? "stop" : "mic"}
        kind={active ? "danger" : ""}
        onClick={() => {
          if (active) {
            rec.current.stop();
            recognition.current?.stop();
          } else start();
        }}
      >
        {active ? "Stop recording" : label}
      </Button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </>
  );
}
function fallbackGuide(text, cards) {
  return {
    title: "Study guide",
    overview: text.split(/\n+/).find(Boolean),
    sections: cards.map((c) => ({ title: c.term, body: c.definition })),
    cards,
  };
}
export function Materials({ kind, sourceSet }) {
  const { list, change, notify } = useStudy(),
    sets = list("sets"),
    [text, setText] = useState(""),
    [title, setTitle] = useState(""),
    [audio, setAudio] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [selected, setSelected] = useState(""),
    [modal, setModal] = useState(false),
    [renaming, setRenaming] = useState(null),
    [removing, setRemoving] = useState(null);
  const [editing, setEditing] = useState(false),
    [edited, setEdited] = useState(null);
  const item = list("materials").find((x) => x.id === selected),
    [line, setLine] = useState(0),
    [playing, play] = useState(false),
    playToken = useRef(0);
  const name = {
    guides: "Study Guides",
    podcasts: "Podcasts",
    tests: "Practice Tests",
    lecture: "Audio Notes",
  }[kind];
  function fill(s) {
    setTitle(s.title);
    setText(s.cards.map((c) => c.term + ": " + c.definition).join("\n"));
    setModal(false);
  }
  useEffect(() => {
    if (sourceSet) fill(sourceSet);
    return () => {
      playToken.current++;
      stopSpeaking();
    };
  }, []);
  function stop() {
    playToken.current++;
    stopSpeaking();
    play(false);
  }
  function listen(index) {
    stop();
    const token = playToken.current;
    play(true);
    function next(i) {
      if (token !== playToken.current) return;
      if (i >= item.lines.length) {
        play(false);
        setLine(0);
        return;
      }
      setLine(i);
      const speakers = [...new Set(item.lines.map((l) => l.speaker))];
      const ok = speak(item.lines[i].text, {
        onEnd: () => next(i + 1),
        alt: speakers.indexOf(item.lines[i].speaker) === 1,
      });
      if (!ok) {
        play(false);
        setError(
          "Speech playback is unavailable in this browser. Read the transcript below.",
        );
      }
    }
    next(index);
  }
  async function create() {
    setBusy(true);
    setError("");
    try {
      let notes = text.trim();
      if (!notes && !audio) throw Error("Add study material first.");
      const task =
        kind === "podcasts"
          ? "podcast"
          : kind === "tests"
            ? "practice"
            : "guide";
      const gen = notes ? await generate(task, notes) : null;
      const cards = (gen?.cards || fromNotes(notes))
        .filter(
          (c) => typeof c.term === "string" && typeof c.definition === "string",
        )
        .map((c) => ({ ...c, id: id() }));
      if (!cards.length && kind === "tests")
        throw Error(
          "Include term–definition pairs or sentences to generate practice questions.",
        );
      const key = id(),
        setId = id(),
        base = {
          id: key,
          kind,
          title: title.trim() || gen?.title || name.replace(/s$/, ""),
          at: Date.now(),
          notes,
          audio,
          model: !!gen,
        };
      if (kind === "podcasts") {
        const lines =
          gen?.lines ||
          (cards.length
            ? cards.map((c) => [c.term, c.definition])
            : notes
                .split(/(?<=[.!?])\s+/)
                .map((s, i) => ["Review point " + (i + 1), s])
          ).flatMap(([a, b]) => [
            { speaker: "Alex", text: "How would you explain " + a + "?" },
            { speaker: "Sam", text: b },
          ]);
        change("materials", key, { ...base, lines });
      } else {
        const guide = gen?.sections ? gen : fallbackGuide(notes, cards);
        if (cards.length)
          change("sets", setId, {
            id: setId,
            title: base.title,
            description: "Created from your study material",
            folder: "",
            cards,
          });
        change("materials", key, {
          ...base,
          overview: guide.overview,
          sections: guide.sections,
          setId: cards.length ? setId : null,
        });
        if (kind === "tests") {
          go("/test/" + setId);
          return;
        }
      }
      stop();
      setSelected(key);
      setLine(0);
      setText("");
      setTitle("");
      setAudio("");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="library page">
      <div className="section-symbol">
        <Icon
          name={
            kind === "podcasts"
              ? "podcast"
              : kind === "tests"
                ? "test"
                : kind === "lecture"
                  ? "mic"
                  : "guide"
          }
        />
      </div>
      <h1>{kind === "lecture" ? name : "Your library"}</h1>
      {kind !== "lecture" && <LibraryTabs current={kind} />}
      {item ? (
        <>
          <div className="row between wrap">
            <h2>{item.title}</h2>
            <Button
              onClick={() => {
                stop();
                setSelected("");
              }}
            >
              Back to {name.toLowerCase()}
            </Button>
          </div>
          {item.sections && (
            <Button
              icon="edit"
              onClick={() => {
                setEdited(structuredClone(item));
                setEditing(true);
              }}
            >
              Edit study guide
            </Button>
          )}
          {item.audio && <audio controls src={item.audio} />}
          {item.lines ? (
            <>
              <div className="podcast-hero">
                <PlayerPanel
                  title={item.title}
                  playing={playing}
                  onPlay={() => (playing ? stop() : listen(line))}
                />
              </div>
              <h3>Transcript</h3>
              {item.lines.map((l, i) => (
                <button
                  className={
                    "transcript " + (playing && line === i ? "active" : "")
                  }
                  key={i}
                  onClick={() => listen(i)}
                >
                  <strong>{l.speaker}</strong> {l.text}
                </button>
              ))}
            </>
          ) : (
            <>
              <p>{item.overview}</p>
              {item.sections?.map((s, i) => (
                <details key={i} open>
                  <summary>{s.title}</summary>
                  <p>{s.body}</p>
                </details>
              ))}
              {item.setId && (
                <div className="row">
                  <Button icon="cards" onClick={() => go("/set/" + item.setId)}>
                    Study flashcards
                  </Button>
                  <Button icon="test" onClick={() => go("/test/" + item.setId)}>
                    Take a test
                  </Button>
                </div>
              )}
              {item.notes && (
                <details>
                  <summary>Original notes</summary>
                  <p className="pre">{item.notes}</p>
                </details>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <section className="panel stack">
            <h2>
              {kind === "lecture"
                ? "Record or upload a lecture"
                : kind === "podcasts"
                  ? "Make a podcast from your notes"
                  : kind === "tests"
                    ? "Create a practice test"
                    : "Create a study guide"}
            </h2>
            <input
              aria-label="Material title"
              placeholder="Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <textarea
              rows="6"
              placeholder={
                kind === "lecture"
                  ? "Lecture transcript or notes…"
                  : "Paste your notes or course materials here…"
              }
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <div className="row wrap">
              <label className="file-link">
                <Icon name="upload" /> Upload document
                <input
                  type="file"
                  accept=".txt,.md,.csv,.tsv,.srt,.vtt,.docx,.pdf"
                  onChange={async (e) => {
                    try {
                      if (e.target.files[0])
                        setText(await readFileText(e.target.files[0]));
                    } catch (x) {
                      setError(x.message);
                    }
                  }}
                />
              </label>
              <Button icon="cards" onClick={() => setModal(true)}>
                Use a set
              </Button>
            </div>
            {kind === "lecture" && (
              <>
                <div className="row wrap">
                  <Recorder
                    onRecorded={setAudio}
                    onTranscript={(s) => setText((t) => t + " " + s)}
                  />
                  <label className="file-link">
                    Upload audio
                    <input
                      type="file"
                      accept="audio/*"
                      onChange={async (e) => {
                        if (e.target.files[0])
                          setAudio(await fileData(e.target.files[0]));
                      }}
                    />
                  </label>
                </div>
                {audio && <audio controls src={audio} />}
                {audio && (
                  <Button
                    icon="text"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setError("");
                      try {
                        const blob = await (await fetch(audio)).blob();
                        const form = new FormData();
                        const ext = blob.type.includes("mp4")
                          ? "mp4"
                          : blob.type.includes("mpeg")
                            ? "mp3"
                            : blob.type.includes("wav")
                              ? "wav"
                              : "webm";
                        form.append("file", blob, "lecture." + ext);
                        const r = await fetch("/api/transcribe", {
                          method: "POST",
                          body: form,
                        });
                        if (!r.ok)
                          throw Error(
                            "Transcription needs a configured speech service. You can paste or upload a transcript.",
                          );
                        setText((await r.json()).text);
                      } catch (e) {
                        setError(e.message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Transcribe recording
                  </Button>
                )}
                <small className="muted">
                  Live captions depend on browser support. Add a transcript to
                  make flashcards from an uploaded recording.
                </small>
              </>
            )}
            <Button
              kind="primary"
              disabled={
                busy || (!text.trim() && !(audio && kind === "lecture"))
              }
              onClick={create}
            >
              {busy
                ? "Creating…"
                : kind === "lecture"
                  ? "Save audio note"
                  : "Generate " +
                    {
                      guides: "study guide",
                      podcasts: "podcast",
                      tests: "practice test",
                    }[kind]}
            </Button>
          </section>
          <h2>Saved {name.toLowerCase()}</h2>
          {list("materials").filter((x) => x.kind === kind).length === 0 ? (
            <p className="muted">Your {name.toLowerCase()} will appear here.</p>
          ) : (
            list("materials")
              .filter((x) => x.kind === kind)
              .reverse()
              .map((x) => (
                <ItemRow
                  key={x.id}
                  icon={kind === "podcasts" ? "podcast" : kind === "tests" ? "test" : kind === "lecture" ? "mic" : "guide"}
                  title={x.title}
                  meta={new Date(x.at).toLocaleDateString()}
                  onOpen={() => {
                    setSelected(x.id);
                    setLine(0);
                  }}
                  menu={[
                    {
                      label: "Open",
                      icon: "open",
                      onClick: () => {
                        setSelected(x.id);
                        setLine(0);
                      },
                    },
                    x.setId && { label: "Study flashcards", icon: "cards", onClick: () => go("/set/" + x.setId) },
                    { label: "Rename", icon: "edit", onClick: () => setRenaming({ ...x }) },
                    "divider",
                    { label: "Delete", icon: "trash", danger: true, onClick: () => setRemoving(x) },
                  ]}
                />
              ))
          )}
        </>
      )}
      {editing && edited && (
        <Modal title="Edit study guide" close={() => setEditing(false)}>
          <div className="stack">
            <input
              aria-label="Guide title"
              value={edited.title}
              onChange={(e) => setEdited({ ...edited, title: e.target.value })}
            />
            <textarea
              aria-label="Overview"
              value={edited.overview || ""}
              onChange={(e) =>
                setEdited({ ...edited, overview: e.target.value })
              }
            />
            {edited.sections.map((s, i) => (
              <label className="form-label" key={i}>
                {s.title}
                <textarea
                  value={s.body}
                  onChange={(e) =>
                    setEdited({
                      ...edited,
                      sections: edited.sections.map((part, j) =>
                        j === i ? { ...part, body: e.target.value } : part,
                      ),
                    })
                  }
                />
              </label>
            ))}
            <Button
              kind="primary"
              onClick={() => {
                change("materials", edited.id, edited);
                setEditing(false);
              }}
            >
              Save guide
            </Button>
          </div>
        </Modal>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {renaming && (
        <Modal title="Rename" close={() => setRenaming(null)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (renaming.title.trim())
                change("materials", renaming.id, { ...renaming, title: renaming.title.trim() });
              setRenaming(null);
            }}
          >
            <input
              autoFocus
              aria-label="Title"
              value={renaming.title}
              onChange={(e) => setRenaming({ ...renaming, title: e.target.value })}
            />
            <div className="row end">
              <Button type="button" onClick={() => setRenaming(null)}>Cancel</Button>
              <Button kind="primary" disabled={!renaming.title.trim()}>Save</Button>
            </div>
          </form>
        </Modal>
      )}
      {removing && (
        <Confirm
          title={"Delete “" + removing.title + "”?"}
          body={
            removing.setId
              ? "This removes it from your library. The flashcard set it created stays."
              : "This removes it from your library."
          }
          onConfirm={() => {
            if (selected === removing.id) setSelected("");
            change("materials", removing.id, null);
          }}
          close={() => setRemoving(null)}
        />
      )}
      {modal && (
        <Modal close={() => setModal(false)} title="Choose a flashcard set">
          <SetList sets={sets} onOpen={fill} />
        </Modal>
      )}
    </main>
  );
}
function PlayerPanel({ title, playing, onPlay }) {
  return (
    <div className="row">
      <Button icon={playing ? "pause" : "play"} onClick={onPlay}>
        {playing ? "Pause" : "Listen"}
      </Button>
      <strong>{title}</strong>
    </div>
  );
}
