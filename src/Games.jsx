import React, { useEffect, useRef, useState } from "react";
import { Button, Icon, Tool } from "./ui.jsx";
import { useStudy } from "./store.jsx";
import { go, makeQuestion, shuffle } from "./core.js";
const pieces = [
  [[0, 0]],
  [
    [0, 0],
    [1, 0],
  ],
  [
    [0, 0],
    [1, 0],
    [1, 1],
  ],
  [
    [0, 0],
    [0, 1],
    [0, 2],
  ],
  [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ],
];
const shapes = () =>
  Array.from(
    { length: 3 },
    () => pieces[Math.floor(Math.random() * pieces.length)],
  );
const palette = ["#6251ed", "#37aeba", "#ed916f", "#e9ad39", "#d76eac"];
const gems = ["●", "◆", "★", "▲", "♥"];
function matchingLines(board) {
  const cells = new Set();
  for (let i = 0; i < 36; i++) {
    const row = Math.floor(i / 6),
      col = i % 6;
    for (const delta of [1, 6]) {
      if ((delta === 1 && col > 3) || (delta === 6 && row > 3)) continue;
      if (board[i] === board[i + delta] && board[i] === board[i + delta * 2]) {
        cells.add(i);
        cells.add(i + delta);
        cells.add(i + delta * 2);
      }
    }
  }
  return cells;
}
function freshGems() {
  const board = [];
  for (let i = 0; i < 36; i++) {
    const pool = [0, 1, 2, 3, 4].filter(
      (v) =>
        !(i % 6 >= 2 && board[i - 1] === v && board[i - 2] === v) &&
        !(i >= 12 && board[i - 6] === v && board[i - 12] === v),
    );
    board.push(shuffle(pool)[0]);
  }
  return board;
}
function canPlace(board, shape, i) {
  return shape?.every(
    ([x, y]) =>
      (i % 8) + x < 8 && Math.floor(i / 8) + y < 8 && !board[i + x + y * 8],
  );
}
export default function Games({ set, mode }) {
  const { log } = useStudy(),
    name = mode[0].toUpperCase() + mode.slice(1),
    [started, start] = useState(false),
    [done, end] = useState(false),
    [tiles, setTiles] = useState([]),
    [pick, select] = useState(null),
    [message, say] = useState(""),
    [elapsed, setElapsed] = useState(0),
    [score, points] = useState(0),
    [board, update] = useState([]),
    [tray, fill] = useState([]),
    [shapeIndex, selectShape] = useState(0),
    [quest, ask] = useState(null),
    [moves, count] = useState(12),
    startAt = useRef(0),
    penalty = useRef(0);
  function question() {
    ask(makeQuestion(shuffle(set.cards)[0], set.cards, "Multiple choice"));
  }
  function reset() {
    start(true);
    end(false);
    select(null);
    say("");
    points(0);
    setElapsed(0);
    startAt.current = Date.now();
    penalty.current = 0;
    ask(null);
    selectShape(0);
    count(12);
    if (mode === "match") {
      const selected = shuffle(set.cards).slice(0, 6);
      setTiles(
        shuffle(
          selected.flatMap((c) =>
            ["term", "definition"].map((side) => ({
              key: c.id + side,
              side,
              text: c[side],
              card: c,
            })),
          ),
        ),
      );
    }
    if (mode === "blocks") {
      update(Array(64).fill(0));
      fill(shapes());
    }
    if (mode === "charms") update(freshGems());
  }
  useEffect(() => {
    if (!started || done || mode !== "match") return;
    const t = setInterval(
      () => setElapsed((Date.now() - startAt.current) / 1000 + penalty.current),
      100,
    );
    return () => clearInterval(t);
  }, [started, done]);
  function finish(value) {
    end(true);
    log(set.id, name, value);
  }
  function match(tile) {
    if (!pick) {
      select(tile);
      return;
    }
    if (tile.key === pick.key) {
      select(null);
      return;
    }
    const valid =
      pick.side !== tile.side &&
      (pick.card.id === tile.card.id ||
        pick.card.term === tile.card.term ||
        pick.card.definition === tile.card.definition);
    if (valid) {
      const rest = tiles.filter((t) => ![tile.key, pick.key].includes(t.key));
      setTiles(rest);
      say("Pair matched!");
      if (!rest.length) {
        const time = (Date.now() - startAt.current) / 1000 + penalty.current;
        setElapsed(time);
        finish(time.toFixed(1) + " seconds");
      }
    } else {
      penalty.current++;
      say("Try another pair · +1 second");
    }
    select(null);
  }
  function place(i) {
    if (!canPlace(board, tray[shapeIndex], i)) {
      say("That piece does not fit here.");
      return;
    }
    const b = [...board],
      shape = tray[shapeIndex];
    for (const [x, y] of shape) b[i + x + y * 8] = shapeIndex + 1;
    const clear = new Set();
    for (let j = 0; j < 8; j++) {
      const row = Array.from({ length: 8 }, (_, x) => j * 8 + x),
        col = Array.from({ length: 8 }, (_, y) => y * 8 + j);
      for (const line of [row, col])
        if (line.every((k) => b[k])) line.forEach((k) => clear.add(k));
    }
    clear.forEach((k) => (b[k] = 0));
    const value = score + shape.length + clear.size * 2;
    points(value);
    update(b);
    const rest = tray.map((s, k) => (k === shapeIndex ? null : s));
    fill(rest);
    selectShape(rest.findIndex(Boolean));
    say(clear.size ? "Line cleared!" : "Piece placed.");
    if (rest.every((s) => !s)) question();
    else if (!rest.some((s) => s && b.some((_, k) => canPlace(b, s, k))))
      finish(value + " points");
  }
  function charm(i) {
    if (pick === null) {
      select(i);
      return;
    }
    if (pick === i) {
      select(null);
      return;
    }
    if (
      Math.abs((i % 6) - (pick % 6)) +
        Math.abs(Math.floor(i / 6) - Math.floor(pick / 6)) !==
      1
    ) {
      select(i);
      return;
    }
    let b = [...board];
    [b[pick], b[i]] = [b[i], b[pick]];
    select(null);
    let line = matchingLines(b);
    if (!line.size) {
      say("Swap adjacent charms to line up three.");
      return;
    }
    const bonus = [...line].some((k) => b[k] === 2);
    let gain = 0;
    while (line.size) {
      gain += line.size;
      for (let col = 0; col < 6; col++) {
        const keep = b.filter((_, k) => k % 6 === col && !line.has(k));
        while (keep.length < 6) keep.unshift(Math.floor(Math.random() * 5));
        keep.forEach((v, j) => (b[j * 6 + col] = v));
      }
      line = matchingLines(b);
    }
    update(b);
    points(score + gain);
    count(moves - 1);
    say(gain + " charms cleared.");
    if (bonus) question();
    else if (moves <= 1) finish(score + gain + " points");
  }
  function reward(v) {
    const right = v === quest.correct;
    ask(null);
    say(right ? "Correct!" : "Correct answer · " + quest.correct);
    if (mode === "blocks") {
      if (right) {
        const t = shapes();
        fill(t);
        selectShape(0);
        if (!t.some((s) => board.some((_, k) => canPlace(board, s, k))))
          finish(score + " points");
      } else question();
    }
    if (mode === "charms") {
      if (right) count((m) => m + 3);
      else if (moves <= 0) finish(score + " points");
    }
  }
  const description = {
    match: "Match each term with its definition. A wrong pair adds one second.",
    blocks:
      "Select a piece and place it on the board. Clear full rows and columns. Answer a study question to earn three more pieces.",
    charms:
      "Swap neighboring charms to match three or more. Match stars and answer a question to earn extra moves.",
  }[mode];
  return (
    <main className="library game-page page">
      <div className="row between">
        <span className="eyebrow">{set.title}</span>
        <Tool
          icon="close"
          label="Return to set"
          onClick={() => go("/set/" + set.id)}
        />
      </div>
      <h1>{name}</h1>
      {!started || done ? (
        <section className="panel stack">
          <h2>{done ? "Round complete" : "How to play"}</h2>
          <p>
            {done
              ? mode === "match"
                ? elapsed.toFixed(1) + " seconds"
                : score + " points"
              : description}
          </p>
          <Button kind="primary" onClick={reset}>
            {done ? "Play again" : "Start game"}
          </Button>
        </section>
      ) : (
        <>
          <div className="row between">
            <b>
              {mode === "match" ? elapsed.toFixed(1) + " s" : score + " points"}
            </b>
            {mode === "charms" && <b>{moves} moves</b>}
            <Button onClick={reset}>Restart</Button>
          </div>
          {quest ? (
            <section className="panel stack">
              <h2>
                {mode === "blocks" ? "Earn more pieces" : "Earn extra moves"}
              </h2>
              <p>{quest.prompt}</p>
              <div className="answer-grid">
                {quest.choices.map((v) => (
                  <button className="answer" onClick={() => reward(v)} key={v}>
                    {v}
                  </button>
                ))}
              </div>
            </section>
          ) : mode === "match" ? (
            <div className="match-board">
              {tiles.map((t) => (
                <button
                  className={
                    "match-tile " + (pick?.key === t.key ? "selected" : "")
                  }
                  key={t.key}
                  onClick={() => match(t)}
                >
                  {t.text}
                </button>
              ))}
            </div>
          ) : mode === "blocks" ? (
            <>
              <div className="board block-board">
                {board.map((v, i) => (
                  <button
                    key={i}
                    aria-label={
                      "Place at row " +
                      (Math.floor(i / 8) + 1) +
                      " column " +
                      ((i % 8) + 1)
                    }
                    style={{ background: v ? palette[v - 1] : undefined }}
                    onClick={() => place(i)}
                  />
                ))}
              </div>
              <div className="row center">
                {tray.map(
                  (s, i) =>
                    s && (
                      <button
                        key={i}
                        aria-label={"Select piece " + (i + 1)}
                        className={
                          "piece " + (shapeIndex === i ? "selected" : "")
                        }
                        onClick={() => selectShape(i)}
                      >
                        {s.map(([x, y]) => (
                          <i
                            key={x + "," + y}
                            style={{
                              left: 12 + x * 14,
                              top: 12 + y * 14,
                              background: palette[i],
                            }}
                          />
                        ))}
                      </button>
                    ),
                )}
              </div>
            </>
          ) : (
            <>
              <div className="board charm-board">
                {board.map((v, i) => (
                  <button
                    className={pick === i ? "selected" : ""}
                    key={i}
                    aria-label={gems[v] + " at " + (i + 1)}
                    style={{ color: palette[v] }}
                    onClick={() => charm(i)}
                  >
                    {gems[v]}
                  </button>
                ))}
              </div>
              <Button
                icon="shuffle"
                onClick={() => {
                  update(freshGems());
                  select(null);
                  say("Board shuffled.");
                }}
              >
                Shuffle board
              </Button>
            </>
          )}
          <p className="muted" role="status">
            {message}
          </p>
        </>
      )}
    </main>
  );
}
