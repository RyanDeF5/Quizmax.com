import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { transcribe, pdfText } from "./media.js";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { handleAI } from "./model.js";
const dir = process.env.QUIZMAX_DATA_DIR || join(homedir(), ".quizmax");
const locks = new Map();
async function serial(key, fn) {
  const prior = locks.get(key) || Promise.resolve(),
    next = prior.catch(() => {}).then(fn);
  locks.set(key, next);
  try {
    return await next;
  } finally {
    if (locks.get(key) === next) locks.delete(key);
  }
}
export async function localApi(req, res, path) {
  if (
    req.headers.origin &&
    new URL(req.headers.origin).host !== req.headers.host
  ) {
    res.writeHead(403);
    return res.end();
  }
  if (
    !["127.0.0.1", "localhost", "[::1]"].includes(
      new URL("http://" + req.headers.host).hostname,
    )
  ) {
    res.writeHead(403);
    return res.end();
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
    size += chunk.length;
    if (size > 24000000) {
      res.writeHead(413);
      return res.end();
    }
  }
  const send = (status, value, headers = {}) => {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...headers,
    });
    res.end(JSON.stringify(value));
  };
  const rawBody = Buffer.concat(chunks);
  if (path === "/api/pdf" && req.method === "POST") {
    if (process.platform === "darwin") {
      try {
        const text = await new Promise((resolve, reject) => {
          const child = spawn(
            "/usr/bin/swift",
            [fileURLToPath(new URL("./pdf.swift", import.meta.url))],
            { stdio: ["pipe", "pipe", "ignore"] },
          );
          let out = "";
          child.stdout.on("data", (v) => (out += v));
          child.on("error", reject);
          child.on("close", (code) =>
            code === 0 ? resolve(out) : reject(Error()),
          );
          child.stdin.on("error", () => {});
          child.stdin.end(rawBody);
        });
        return send(200, { text });
      } catch {}
    }
    const result = await pdfText(rawBody, process.env);
    return send(result.status, result.data);
  }
  if (path === "/api/transcribe" && req.method === "POST") {
    const form = await new Response(rawBody, {
      headers: { "Content-Type": req.headers["content-type"] },
    }).formData();
    const result = await transcribe(form.get("file"), process.env);
    return send(result.status, result.data);
  }
  const body = rawBody.toString("utf8");
  if (path === "/api/generate" && req.method === "POST") {
    const result = await handleAI(JSON.parse(body), process.env);
    return send(result.status, result.data);
  }
  if (
    path !== "/api/library" &&
    !/^\/api\/rooms\/[a-zA-Z0-9-]{8,80}$/.test(path)
  )
    return send(404, {});
  const key = path.split("/").pop(),
    file = join(dir, key + ".json");
  await mkdir(dir, { recursive: true });
  return serial(key, async () => {
    let raw;
    try {
      raw = await readFile(file, "utf8");
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    const etag = raw ? createHash("sha256").update(raw).digest("hex") : "empty";
    if (req.method === "GET")
      return send(
        !raw && path !== "/api/library" ? 404 : 200,
        JSON.parse(raw || "{}"),
        { ETag: etag },
      );
    if (req.method !== "PUT") return send(405, {});
    if (req.headers["if-match"] !== etag) return send(412, {});
    JSON.parse(body);
    const tmp = file + "." + randomUUID();
    await writeFile(tmp, body, { mode: 0o600 });
    await rename(tmp, file);
    return send(200, { ok: true });
  });
}
