import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

process.env.QUIZMAX_SECRET_STORE = "file";
const { decrypt, effectiveEnv, encrypt, publicSettings, saveSettings } = await import(
  "../server/settings.js"
);
const KEY = "sk_test_" + "a1b2c3d4e5f6g7h8i9j0";

test("API keys round-trip through AES-256-GCM and reject tampering", () => {
  const key = randomBytes(32),
    box = encrypt(KEY, key);
  assert.notEqual(box.data, KEY);
  assert.equal(decrypt(box, key), KEY);
  assert.throws(() => decrypt({ ...box, data: Buffer.from("x").toString("base64") }, key));
  assert.throws(() => decrypt(box, randomBytes(32)));
});

test("saved keys are encrypted on disk, hidden from the page and used by the server", async () => {
  const dir = await mkdtemp(join(tmpdir(), "quizmax-settings-"));
  try {
    await saveSettings(dir, {
      secrets: { elevenlabs: KEY },
      ai: { url: "http://quasar:1234/v1", chatModel: "gemma" },
      voice: { model: "eleven_multilingual_v2" },
    });
    const raw = await readFile(join(dir, "settings.json"), "utf8");
    assert.ok(!raw.includes(KEY), "the key is not stored in plain text");
    assert.equal((await stat(join(dir, "settings.json"))).mode & 0o777, 0o600);
    assert.equal((await stat(join(dir, ".settings-key"))).mode & 0o777, 0o600);

    const page = await publicSettings(dir, {});
    assert.ok(!JSON.stringify(page).includes(KEY), "the page never receives the key");
    assert.deepEqual(page.secrets.elevenlabs.set, true);
    assert.equal(page.secrets.elevenlabs.hint, KEY.slice(-4));
    assert.equal(page.ai.url, "http://quasar:1234/v1");

    const env = await effectiveEnv(dir, { QUIZMAX_AI_URL: "http://other/v1" });
    assert.equal(env.ELEVENLABS_API_KEY, KEY);
    assert.equal(env.QUIZMAX_AI_URL, "http://quasar:1234/v1");
    assert.equal(env.QUIZMAX_AI_MODEL, "gemma");
    assert.equal(env.ELEVENLABS_MODEL, "eleven_multilingual_v2");

    await saveSettings(dir, { secrets: { elevenlabs: null } });
    assert.equal((await publicSettings(dir, {})).secrets.elevenlabs.set, false);
    assert.equal((await effectiveEnv(dir, {})).ELEVENLABS_API_KEY, undefined);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("settings reject bad values and unknown fields", async () => {
  const dir = await mkdtemp(join(tmpdir(), "quizmax-settings-"));
  try {
    await assert.rejects(saveSettings(dir, { ai: { url: "ftp://x" } }));
    await assert.rejects(saveSettings(dir, { ai: { hack: "1" } }));
    await assert.rejects(saveSettings(dir, { voice: { model: "gpt" } }));
    await assert.rejects(saveSettings(dir, { secrets: { elevenlabs: "short" } }));
    await assert.rejects(saveSettings(dir, { secrets: { other: KEY } }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("an ElevenLabs key ID is refused with a clear message", async () => {
  const dir = await mkdtemp(join(tmpdir(), "quizmax-settings-"));
  try {
    await assert.rejects(saveSettings(dir, { secrets: { elevenlabs: "abcd1234efgh5678ijkl" } }), /starts? with sk_/);
    await saveSettings(dir, { prompts: { explain: "Be brief." } });
    assert.equal((await effectiveEnv(dir, {})).prompts.explain, "Be brief.");
    await saveSettings(dir, { prompts: { explain: "" } });
    assert.equal((await effectiveEnv(dir, {})).prompts, undefined);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
