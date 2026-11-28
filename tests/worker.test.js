import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { handleAI } from "../server/model.js";
const src = await readFile(
  new URL("../dist/server/index.js", import.meta.url),
  "utf8",
);
const worker = (
  await import(
    "data:text/javascript;base64," + Buffer.from(src).toString("base64")
  )
).default;
function bucket() {
  const data = new Map();
  return {
    async get(k) {
      return data.get(k);
    },
    async put(k, body, { onlyIf }) {
      const prior = data.get(k);
      if (
        (onlyIf.etagDoesNotMatch === "*" && prior) ||
        (onlyIf.etagMatches && onlyIf.etagMatches !== prior?.etag)
      )
        return null;
      const obj = { body, etag: crypto.randomUUID() };
      data.set(k, obj);
      return obj;
    },
  };
}
function call(
  path,
  env,
  { user = "student", method = "GET", headers = {}, body } = {},
) {
  return worker.fetch(
    new Request("https://study.example" + path, {
      method,
      headers: {
        ...(user ? { "oai-authenticated-user-id": user } : {}),
        ...headers,
      },
      body,
    }),
    env,
  );
}
test("worker serves bundled React app, CSS, offline cache and 404s", async () => {
  for (const [url, type] of [
    ["/", "text/html"],
    ["/app.css", "text/css"],
    ["/app.js", "text/javascript"],
    ["/sw.js", "text/javascript"],
  ]) {
    const r = await call(url, {});
    assert.equal(r.status, 200);
    assert.ok(r.headers.get("content-type").startsWith(type));
  }
  assert.equal((await call("/missing", {})).status, 404);
});
test("library enforces identity, separate user records and conditional updates", async () => {
  const env = { BUCKET: bucket() };
  assert.equal((await call("/api/library", env, { user: "" })).status, 401);
  const empty = await call("/api/library", env);
  assert.equal(empty.headers.get("etag"), "empty");
  const put = (tag, body) =>
    call("/api/library", env, {
      method: "PUT",
      headers: { "If-Match": tag },
      body: JSON.stringify(body),
    });
  assert.equal((await put("empty", { hello: "world" })).status, 200);
  assert.equal((await put("empty", {})).status, 412);
  const read = await call("/api/library", env);
  assert.deepEqual(await read.json(), { hello: "world" });
  assert.equal(
    (await put(read.headers.get("etag"), { second: true })).status,
    200,
  );
  assert.deepEqual(
    await (await call("/api/library", env, { user: "other" })).json(),
    {},
  );
});
test("room updates detect stale scores and keep room data separate from a library", async () => {
  const env = { BUCKET: bucket() },
    path = "/api/rooms/abcd1234";
  assert.equal((await call(path, env)).status, 404);
  assert.equal(
    (
      await call(path, env, {
        method: "PUT",
        headers: { "If-Match": "empty" },
        body: '{"players":{}}',
      })
    ).status,
    200,
  );
  const r = await call(path, env, { user: "second" });
  assert.deepEqual(await r.json(), { players: {} });
  assert.equal(
    (
      await call(path, env, {
        method: "PUT",
        headers: { "If-Match": "outdated" },
        body: "{}",
      })
    ).status,
    412,
  );
});
test("study generation reports missing model configuration", async () => {
  assert.equal(
    (await handleAI({ task: "cards", text: "Greek study" }, {})).status,
    503,
  );
});
test("model integration accepts a generated guide from a configured endpoint", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, "http://127.0.0.1:11434/v1/chat/completions");
    assert.ok(JSON.parse(opts.body).messages[0].content.includes("guide"));
    return Response.json({
      choices: [
        {
          message: {
            content: '{"title":"Mechanics","sections":[],"cards":[]}',
          },
        },
      ],
    });
  });
  const r = await handleAI(
    { task: "guide", text: "Force is a push." },
    {
      QUIZMAX_MODEL_URL: "http://127.0.0.1:11434/v1/chat/completions",
      QUIZMAX_MODEL: "study-model",
    },
  );
  assert.equal(r.data.title, "Mechanics");
});
