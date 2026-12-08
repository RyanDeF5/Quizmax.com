import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { seedSets, seedFolders } from "./seed.js";
import { id, validSet, download } from "./core.js";
export const StudyContext = createContext(null);
export const useStudy = () => useContext(StudyContext);
const seed = {};
function initial(group, key, value) {
  seed[group + "/" + key] = { value, time: 0, nonce: "" };
}
seedSets.forEach((s) => initial("sets", s.id, s));
seedFolders.forEach((f) => initial("folders", f, { name: f }));
function merge(a, b) {
  const out = { ...a };
  for (const [key, record] of Object.entries(b)) {
    const old = out[key];
    if (
      !old ||
      old.time < record.time ||
      (old.time === record.time && old.nonce < record.nonce)
    )
      out[key] = record;
  }
  return out;
}
let database;
function db() {
  return (database ??= new Promise((resolve, reject) => {
    let r = indexedDB.open("quizmax-v1", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("records");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
}
async function read() {
  const d = await db();
  return new Promise((resolve, reject) => {
    const result = {};
    const r = d.transaction("records").objectStore("records").openCursor();
    r.onsuccess = () => {
      const c = r.result;
      if (c) {
        result[c.key] = c.value;
        c.continue();
      } else resolve(result);
    };
    r.onerror = () => reject(r.error);
  });
}
async function write(changes) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction("records", "readwrite"),
      s = t.objectStore("records");
    for (const [key, v] of Object.entries(changes)) {
      const prior = s.get(key);
      prior.onsuccess = () => {
        const old = prior.result;
        if (
          !old ||
          v.time > old.time ||
          (v.time === old.time && v.nonce > old.nonce)
        )
          s.put(v, key);
      };
    }
    t.oncomplete = resolve;
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}
export function StudyProvider({ children }) {
  const [records, setRecords] = useState(seed),
    live = useRef(seed),
    [ready, setReady] = useState(false),
    [message, notify] = useState(""),
    [sync, setSync] = useState("On this device");
  const channel = useRef(),
    chain = useRef(Promise.resolve()),
    timer = useRef(),
    working = useRef(false),
    syncAgain = useRef(false);
  function absorb(changes) {
    const next = merge(live.current, changes);
    live.current = next;
    setRecords(next);
  }
  function persist(changes) {
    chain.current = chain.current
      .catch(() => {})
      .then(() => write(changes))
      .catch(() =>
        notify(
          "Device storage is full or unavailable. Export a backup before closing.",
        ),
      );
  }
  async function synchronize() {
    if (location.protocol === "file:" || !navigator.onLine) return;
    if (working.current) {
      syncAgain.current = true;
      return;
    }
    working.current = true;
    try {
      for (let i = 0; i < 4; i++) {
        const r = await fetch("/api/library", { cache: "no-store" });
        if (!r.ok || !r.headers.get("content-type")?.includes("json")) {
          setSync("On this device");
          break;
        }
        const remote = await r.json(),
          combined = merge(remote, live.current),
          incoming = {};
        for (const [k, v] of Object.entries(combined))
          if (
            v !== live.current[k] &&
            (v.time !== live.current[k]?.time ||
              v.nonce !== live.current[k]?.nonce)
          )
            incoming[k] = v;
        if (Object.keys(incoming).length) {
          absorb(incoming);
          persist(incoming);
        }
        if (
          !Object.keys(combined).some(
            (k) => combined[k].nonce !== remote[k]?.nonce,
          )
        ) {
          setSync("Synced");
          break;
        }
        const saved = await fetch("/api/library", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "If-Match": r.headers.get("ETag") || "empty",
          },
          body: JSON.stringify(combined),
        });
        if (saved.status === 412) continue;
        setSync(saved.ok ? "Synced" : "On this device");
        break;
      }
    } catch {
      setSync("On this device");
    } finally {
      working.current = false;
      if (syncAgain.current) {
        syncAgain.current = false;
        queueSync();
      }
    }
  }
  function queueSync() {
    clearTimeout(timer.current);
    timer.current = setTimeout(synchronize, 750);
  }
  useEffect(() => {
    let active = true;
    read()
      .then((ch) => {
        if (active) absorb(ch);
      })
      .catch(() => notify("Device storage is unavailable."))
      .finally(() => {
        if (active) {
          setReady(true);
          queueSync();
        }
      });
    if (globalThis.BroadcastChannel) {
      channel.current = new BroadcastChannel("quizmax-changes");
      channel.current.onmessage = (e) => absorb(e.data);
    }
    window.addEventListener("focus", queueSync);
    window.addEventListener("online", queueSync);
    return () => {
      active = false;
      channel.current?.close();
      clearTimeout(timer.current);
      window.removeEventListener("focus", queueSync);
      window.removeEventListener("online", queueSync);
    };
  }, []);
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => notify(""), 5000);
      return () => clearTimeout(t);
    }
  }, [message]);
  function change(group, key, value) {
    const record = {
      value,
      time: Math.max(
        Date.now(),
        (live.current[group + "/" + key]?.time || 0) + 1,
      ),
      nonce: id(),
    };
    const changes = { [group + "/" + key]: record };
    absorb(changes);
    persist(changes);
    channel.current?.postMessage(changes);
    queueSync();
  }
  function backup() {
    download(
      "quizmax-library.json",
      JSON.stringify({
        format: "quizmax-library",
        version: 1,
        records: live.current,
      }),
    );
  }
  async function restore(file) {
    const data = JSON.parse(await file.text());
    if (
      data.format !== "quizmax-library" ||
      data.version !== 1 ||
      !data.records ||
      Array.isArray(data.records) ||
      typeof data.records !== "object"
    )
      throw Error("Choose a Quizmax library backup.");
    for (const [k, r] of Object.entries(data.records)) {
      if (
        !/^[a-z][a-z-]*\/.+/.test(k) ||
        !r ||
        !Object.hasOwn(r, "value") ||
        !Number.isFinite(r.time) ||
        typeof r.nonce !== "string" ||
        (k.startsWith("sets/") && r.value !== null && !validSet(r.value))
      )
        throw Error("This backup contains an invalid record.");
    }
    const next = merge(live.current, data.records);
    const delta = Object.fromEntries(
      Object.entries(next).filter(([k, v]) => live.current[k] !== v),
    );
    await write(delta);
    absorb(delta);
    channel.current?.postMessage(delta);
    queueSync();
    notify("Library restored. Newer changes were kept.");
  }
  const list = (group) =>
    Object.entries(records)
      .filter(([k, r]) => k.startsWith(group + "/") && r.value != null)
      .map(([, r]) => r.value);
  const get = (group, key) => records[group + "/" + key]?.value;
  // The latest value right now, even from code that outlives a render
  // (background work such as the example-sentence writer).
  const peek = (group, key) => live.current[group + "/" + key]?.value;
  const recordAnswer = (sid, cid, correct, extra = {}) => {
    const k = sid + ":" + cid,
      prior = live.current["progress/" + k]?.value || {};
    change("progress", k, {
      ...prior,
      id: k,
      setId: sid,
      cardId: cid,
      correct: (prior.correct || 0) + Number(correct),
      attempts: (prior.attempts || 0) + 1,
      streak: correct ? (prior.streak || 0) + 1 : 0,
      ...extra,
    });
  };
  const log = (setId, mode, detail) => {
    const key = id();
    change("history", key, { id: key, setId, mode, detail, at: Date.now() });
  };
  return (
    <StudyContext.Provider
      value={{
        list,
        get,
        peek,
        change,
        notify,
        recordAnswer,
        log,
        sync,
        ready,
        backup,
        restore,
      }}
    >
      {ready ? children : <main className="loading">Opening Quizmax…</main>}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </StudyContext.Provider>
  );
}
