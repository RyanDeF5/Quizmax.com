// Live AI work for the compute bar: what is running, how far along it is and
// about how long is left. The estimate learns this machine's speed (seconds
// per card) from finished requests and remembers it between visits.
import { useEffect, useState } from "react";

const jobs = new Map();
const SPEED_KEY = "quizmax-ai-speed";
let perItem = (() => {
  try {
    return Number(localStorage.getItem(SPEED_KEY)) || 0.6;
  } catch {
    return 0.6;
  }
})();
const emit = () => globalThis.dispatchEvent?.(new CustomEvent("quizmax-jobs"));

// Start or update a job: { label, total, done, parallel }.
export function trackJob(id, patch) {
  const prior = jobs.get(id);
  jobs.set(id, {
    id,
    startedAt: prior?.startedAt || Date.now(),
    done: 0,
    total: 0,
    parallel: 1,
    ...prior,
    ...patch,
    updatedAt: Date.now(),
  });
  emit();
}
// The last few finished jobs, newest first, for the activity dropdown.
const recent = [];
export const recentJobs = () => recent;
// final: the closing numbers ({ done, total }), when the last update is older.
export function finishJob(id, final) {
  const prior = jobs.get(id);
  if (!prior) return;
  const job = { ...prior, ...final };
  jobs.delete(id);
  if (job.total > 1 || job.done > 0) {
    recent.unshift({ id: id + ":" + Date.now(), label: job.label, done: Math.min(job.done, job.total), total: job.total, at: Date.now() });
    recent.length = Math.min(recent.length, 4);
  }
  emit();
}
// Teach the estimate: one request handled `items` cards in `ms`.
export function recordSpeed(items, ms) {
  if (!items || !ms) return;
  const sample = ms / 1000 / items;
  perItem = perItem * 0.7 + sample * 0.3;
  try {
    localStorage.setItem(SPEED_KEY, perItem.toFixed(3));
  } catch {}
}
// Seconds for `items` cards with `parallel` requests at once.
export const estimateSeconds = (items, parallel = 3) =>
  Math.max(1, Math.ceil((items * perItem) / Math.max(1, Math.min(parallel, items)) + 0.8));

export function useJobs() {
  const [list, setList] = useState(() => [...jobs.values()]);
  useEffect(() => {
    // A job that hasn't moved in 90 s is treated as gone, so the bar can
    // never get stuck on work that ended without saying so.
    const update = () =>
      setList([...jobs.values()].filter((j) => Date.now() - j.updatedAt < 90000));
    addEventListener("quizmax-jobs", update);
    const sweep = setInterval(update, 15000);
    return () => {
      removeEventListener("quizmax-jobs", update);
      clearInterval(sweep);
    };
  }, []);
  return list;
}

export function formatSeconds(s) {
  if (s < 60) return Math.max(1, Math.round(s)) + " s";
  const m = Math.floor(s / 60),
    r = Math.round(s % 60);
  return m + " min" + (r ? " " + r + " s" : "");
}
