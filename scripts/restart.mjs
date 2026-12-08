// npm run restart — stop the Quizmax server on this port (if any), rebuild,
// and start it again in the background so the command returns right away.
// Safe to run from the chat box or any terminal. Logs: ~/.quizmax/server.log
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, openSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const port = Number(process.env.PORT || 4173),
  root = fileURLToPath(new URL("..", import.meta.url)),
  dir = process.env.QUIZMAX_DATA_DIR || join(homedir(), ".quizmax"),
  log = join(dir, "server.log");
const sh = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
};
const running = () =>
  sh("lsof", ["-tiTCP:" + port, "-sTCP:LISTEN"])
    .split("\n")
    .filter(Boolean)
    .map(Number);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

for (const pid of running()) {
  const command = sh("ps", ["-o", "command=", "-p", String(pid)]);
  if (!/build\.mjs/.test(command)) {
    console.error(
      `Port ${port} is used by another program (${command || pid}). Not stopping it.`,
    );
    process.exit(1);
  }
  process.kill(pid, "SIGTERM");
}
for (let i = 0; i < 30 && running().length; i++) await wait(100);
for (const pid of running()) process.kill(pid, "SIGKILL");

mkdirSync(dir, { recursive: true });
const out = openSync(log, "w");
spawn(process.execPath, ["build.mjs", "--serve"], {
  cwd: root,
  detached: true,
  stdio: ["ignore", out, out],
  env: { ...process.env, PORT: String(port) },
}).unref();

for (let i = 0; i < 120; i++) {
  await wait(250);
  try {
    if ((await fetch(`http://127.0.0.1:${port}/`)).ok) {
      console.log(
        `Quizmax restarted at http://127.0.0.1:${port}  (log: ${log})`,
      );
      process.exit(0);
    }
  } catch {}
}
console.error(
  "Quizmax did not start. Last lines of the log:\n" +
    readFileSync(log, "utf8").split("\n").slice(-20).join("\n"),
);
process.exit(1);
