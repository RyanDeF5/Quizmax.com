import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("local server saves a library, rejects stale writes and round-trips a room", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "quizmax-test-"));
  process.env.QUIZMAX_DATA_DIR = directory;
  t.after(async () => {
    delete process.env.QUIZMAX_DATA_DIR;
    await rm(directory, { recursive: true, force: true });
  });
  const { localApi } = await import("../server/local.js");
  async function call(path, method = "GET", data, etag, origin) {
    const req = Readable.from(data ? [Buffer.from(JSON.stringify(data))] : []);
    Object.assign(req, {
      method,
      headers: {
        host: "127.0.0.1:4173",
        origin,
        ...(etag ? { "if-match": etag } : {}),
      },
    });
    const result = {};
    const res = {
      writeHead(status, headers) {
        Object.assign(result, { status, headers });
      },
      end(body) {
        result.body = body ? JSON.parse(body) : null;
      },
    };
    await localApi(req, res, path);
    return result;
  }
  assert.equal((await call("/api/library")).headers.ETag, "empty");
  assert.equal(
    (await call("/api/library", "PUT", { term: "οὗτος" }, "empty")).status,
    200,
  );
  assert.deepEqual((await call("/api/library")).body, { term: "οὗτος" });
  assert.equal(
    (await call("/api/library", "PUT", { term: "old" }, "empty")).status,
    412,
  );
  assert.equal((await call("/api/rooms/abc12345")).status, 404);
  assert.equal(
    (await call("/api/rooms/abc12345", "PUT", { players: {} }, "empty")).status,
    200,
  );
  assert.deepEqual((await call("/api/rooms/abc12345")).body, { players: {} });
  assert.equal(
    (await call("/api/library", "PUT", {}, "empty", "https://other.example"))
      .status,
    403,
  );
});
test("standalone HTML includes its full stylesheet and executable application", async () => {
  const { readFile } = await import("node:fs/promises");
  const s = await readFile(
    new URL("../dist/Quizmax.html", import.meta.url),
    "utf8",
  );
  assert.match(s, /<style>/);
  assert.match(s, /<script>/);
  assert.doesNotMatch(s, /<script[^>]+src="\.\/app.js"/);
  assert.doesNotMatch(s, /<link[^>]+href="\.\/app.css"/);
  assert.match(s, /id="root"/);
});
