import React, { useEffect, useState } from "react";
import { Button, Icon, SetList, Modal } from "./ui.jsx";
import { useStudy } from "./store.jsx";
import { go, id, makeQuestion, shuffle } from "./core.js";
async function readRoom(code) {
  if (location.protocol === "file:") {
    const stored = JSON.parse(
      localStorage.getItem("quizmax-room-" + code) || "null",
    );
    if (!stored) throw Error("Study room not found on this device.");
    return stored;
  }
  const r = await fetch("/api/rooms/" + code, { cache: "no-store" });
  if (!r.ok)
    throw Error(
      r.status === 404
        ? "Study room not found. Check the code."
        : "Room service is unavailable.",
    );
  return { room: await r.json(), etag: r.headers.get("ETag") };
}
async function writeRoom(code, room, tag) {
  if (location.protocol === "file:") {
    const key = "quizmax-room-" + code;
    const current = JSON.parse(localStorage.getItem(key) || "null");
    if ((current?.etag || "empty") !== tag) return false;
    localStorage.setItem(key, JSON.stringify({ room, etag: id() }));
    return true;
  }
  const r = await fetch("/api/rooms/" + code, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "If-Match": tag },
    body: JSON.stringify(room),
  });
  if (r.status === 412) return false;
  if (!r.ok) throw Error("Could not save this room.");
  return true;
}
export default function Rooms({ sourceSet, code }) {
  const { list, change, notify, log } = useStudy(),
    sets = list("sets"),
    [selected, choose] = useState(sourceSet || sets[0]),
    [room, update] = useState(null),
    [name, setName] = useState(""),
    [input, setInput] = useState(""),
    [error, setError] = useState(""),
    [player, playerId] = useState(null),
    [answer, answered] = useState(null),
    [busy, wait] = useState(false);
  useEffect(() => {
    if (!code) return;
    let active = true;
    function refresh() {
      readRoom(code)
        .then((x) => {
          if (active) {
            update(x.room);
            setError("");
          }
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    }
    refresh();
    const timer = setInterval(refresh, 2500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [code]);
  async function run(fn) {
    wait(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      wait(false);
    }
  }
  async function mutate(fn) {
    for (let i = 0; i < 5; i++) {
      const { room: r, etag } = await readRoom(code);
      const next = fn(r);
      if (await writeRoom(code, next, etag)) {
        update(next);
        return;
      }
    }
    throw Error("The room changed. Try again.");
  }
  const me = room?.players?.[player],
    q = room?.questions[me?.pos || 0];
  async function create() {
    const roomId = id().slice(0, 8);
    const questions = shuffle(selected.cards)
      .slice(0, 10)
      .map((c) => {
        const q = makeQuestion(c, selected.cards, "Multiple choice");
        return { prompt: q.prompt, choices: q.choices, correct: q.correct };
      });
    const r = {
      title: selected.title,
      setId: selected.id,
      questions,
      players: {},
      at: Date.now(),
    };
    if (!(await writeRoom(roomId, r, "empty")))
      throw Error("Room code is in use. Try again.");
    change("rooms", roomId, { id: roomId, title: selected.title });
    go("/room/" + roomId);
  }
  async function join() {
    const pid = id();
    await mutate((r) => ({
      ...r,
      players: { ...r.players, [pid]: { name: name.trim(), pos: 0, score: 0 } },
    }));
    playerId(pid);
    answered(null);
  }
  async function next() {
    await mutate((r) => {
      const p = r.players[player];
      if (p.pos !== me.pos) return r;
      return {
        ...r,
        players: {
          ...r.players,
          [player]: {
            ...p,
            pos: p.pos + 1,
            score: p.score + Number(answer === q.correct),
          },
        },
      };
    });
    if (me.pos + 1 === room.questions.length)
      log(room.setId, "Group challenge", me.name + " finished");
    answered(null);
  }
  return (
    <main className="library page">
      <div className="section-symbol">
        <Icon name="groups" />
      </div>
      <h1>{code ? room?.title || "Study room" : "Study groups"}</h1>
      {!code ? (
        <>
          <section className="panel stack">
            <h2>Start a group challenge</h2>
            <p>
              Choose a set and invite players to answer the same questions.
              Scores update as everyone studies.
            </p>
            <label className="form-label">
              Flashcard set
              <select
                value={selected?.id || ""}
                onChange={(e) =>
                  choose(sets.find((s) => s.id === e.target.value))
                }
              >
                {sets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </label>
            <Button
              kind="primary"
              disabled={!selected || busy}
              onClick={() => run(create)}
            >
              Create study room
            </Button>
          </section>
          <section className="panel stack">
            <h2>Join a room</h2>
            <input
              aria-label="Room code"
              value={input}
              placeholder="Enter room code"
              onChange={(e) => setInput(e.target.value)}
            />
            <Button
              disabled={!/^[a-zA-Z0-9-]{8,80}$/.test(input.trim())}
              onClick={() => go("/room/" + input.trim())}
            >
              Join room
            </Button>
          </section>
          {list("rooms").map((x) => (
            <button
              key={x.id}
              className="set-item"
              onClick={() => go("/room/" + x.id)}
            >
              <Icon name="groups" />
              <strong>{x.title}</strong>
              <small>{x.id}</small>
            </button>
          ))}
        </>
      ) : (
        room && (
          <>
            <div className="row between">
              <p>
                Room code <strong>{code}</strong>
              </p>
              <Button
                icon="share"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(location.href);
                    notify("Room link copied.");
                  } catch {
                    notify("Copy the room link from your address bar.");
                  }
                }}
              >
                Copy invite link
              </Button>
            </div>
            <small className="muted">
              Players need access to this Quizmax site. You can also take turns
              on this device.
            </small>
            {!me ? (
              <section className="panel stack">
                <h2>Join the challenge</h2>
                <input
                  value={name}
                  placeholder="Player name"
                  onChange={(e) => setName(e.target.value)}
                />
                <Button
                  kind="primary"
                  disabled={!name.trim() || busy}
                  onClick={() => run(join)}
                >
                  Start round
                </Button>
              </section>
            ) : q ? (
              <section className="panel">
                <p className="eyebrow">
                  {me.name} · Question {me.pos + 1} of {room.questions.length}
                </p>
                <h2>{q.prompt}</h2>
                <div className="answer-grid">
                  {q.choices.map((v) => (
                    <button
                      key={v}
                      className={
                        "answer " +
                        (answer !== null
                          ? v === q.correct
                            ? "correct"
                            : v === answer
                              ? "incorrect"
                              : "dim"
                          : "")
                      }
                      disabled={answer !== null}
                      onClick={() => answered(v)}
                    >
                      {v}
                    </button>
                  ))}
                </div>
                {answer !== null && (
                  <Button
                    kind="primary"
                    disabled={busy}
                    onClick={() => run(next)}
                  >
                    Continue
                  </Button>
                )}
              </section>
            ) : (
              <section className="panel">
                <h2>Round complete</h2>
                <p>
                  {me.score} / {room.questions.length} correct
                </p>
                <Button
                  onClick={() => {
                    playerId(null);
                    setName("");
                  }}
                >
                  Next player
                </Button>
              </section>
            )}
            <h2>Leaderboard</h2>
            {Object.entries(room.players)
              .sort(([, a], [, b]) => b.score - a.score)
              .map(([k, p], i) => (
                <div className="set-item" key={k}>
                  <span>{i + 1}</span>
                  <b>{p.name}</b>
                  <span>
                    {p.score} points · {p.pos}/{room.questions.length}
                  </span>
                </div>
              ))}
          </>
        )
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </main>
  );
}
