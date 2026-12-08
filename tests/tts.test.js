import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_VOICE_ID, VOICES, requestBody, synthesize, voiceFor } from "../server/tts.js";
import { detectLanguage, makeQuestion } from "../src/core.js";
import { marked, plain } from "../src/ai.js";
import { cardsFromFile, parseCSV, parseImport, setAsCSV, setAsText } from "../src/formats.js";

test("ElevenLabs voices: default, chosen and a second podcast host", () => {
  assert.equal(voiceFor(null, false, {}), DEFAULT_VOICE_ID);
  assert.equal(voiceFor("EXAVITQu4vr4xnSDxMaL", false, {}), "EXAVITQu4vr4xnSDxMaL");
  assert.equal(voiceFor("not-a-voice", false, {}), DEFAULT_VOICE_ID);
  assert.equal(voiceFor(null, false, { ELEVENLABS_VOICE_ID: "pFZP5JQG7iQjIQuC4Bku" }), "pFZP5JQG7iQjIQuC4Bku");
  const gender = (id) => VOICES.find((v) => v.id === id).gender;
  assert.notEqual(gender(voiceFor(null, true, {})), gender(DEFAULT_VOICE_ID));
});
test("ElevenLabs requests pin the language and clamp the speed", () => {
  const el = requestBody("καλημέρα", { lang: "el-GR", rate: 2 });
  assert.equal(el.language_code, "el");
  assert.equal(el.voice_settings.speed, 1.2);
  assert.equal(requestBody("hi", { lang: "he-IL" }).language_code, undefined);
  assert.equal(requestBody("hi", { lang: "es-ES", model: "eleven_multilingual_v2" }).language_code, undefined);
});
test("speech without an ElevenLabs key reports 503 so the browser voice takes over", async () => {
  await assert.rejects(synthesize("hello", { env: {} }), (e) => e.status === 503);
});
test("languages are detected from the writing system", () => {
  assert.equal(detectLanguage("οὗτος"), "el-GR");
  assert.equal(detectLanguage("привет"), "ru-RU");
  assert.equal(detectLanguage("¿dónde?"), "es-ES");
  assert.equal(detectLanguage("library"), "en-US");
});
test("example sentences mark the term for highlighting", () => {
  assert.deepEqual(marked("Voy a la **biblioteca** hoy."), [
    { text: "Voy a la ", mark: false },
    { text: "biblioteca", mark: true },
    { text: " hoy.", mark: false },
  ]);
  assert.equal(plain("Voy a la **biblioteca**."), "Voy a la biblioteca.");
});
test("similar wrong answers are preferred when a ranking is available", () => {
  const cards = "abcdefghij".split("").map((t, i) => ({ id: t, term: t, definition: "d" + i }));
  const rank = (_correct, pool) => [...pool].sort();
  for (let i = 0; i < 20; i++) {
    const q = makeQuestion(cards[0], cards, "Multiple choice", false, rank);
    assert.equal(q.choices.length, 4);
    assert.ok(q.choices.filter((c) => c !== "a").every((c) => "bcdefg".includes(c)));
  }
});
test("import splits pasted terms like Quizlet", () => {
  assert.deepEqual(parseImport("dog\tperro\ncat\tgato\n\nbad line"), [
    { term: "dog", definition: "perro" },
    { term: "cat", definition: "gato" },
  ]);
  assert.deepEqual(parseImport("a - one; b - two", "dash", "semicolon"), [
    { term: "a", definition: "one" },
    { term: "b", definition: "two" },
  ]);
  assert.deepEqual(parseImport("x = 1 = one|y = 2", "custom", "custom", { between: " = ", rows: "|" }), [
    { term: "x", definition: "1 = one" },
    { term: "y", definition: "2" },
  ]);
});
test("CSV round-trips commas, quotes and line breaks", () => {
  const set = { cards: [{ term: 'say "hi", friend', definition: "line one\nline two" }, { term: "b", definition: "c" }] };
  const rows = parseCSV(setAsCSV(set));
  assert.deepEqual(rows, [['say "hi", friend', "line one\nline two"], ["b", "c"]]);
  assert.equal(setAsText(set), 'say "hi", friend\tline one line two\nb\tc');
  assert.deepEqual(cardsFromFile("x.csv", "﻿" + setAsCSV(set)).length, 2);
});
test("JSON files import a Quizmax set or a list of cards", () => {
  assert.equal(cardsFromFile("s.json", JSON.stringify({ cards: [{ id: "1", term: "a", definition: "b" }] })).length, 1);
  assert.equal(cardsFromFile("s.json", JSON.stringify([{ term: "a", definition: "b" }, { term: "", definition: "x" }])).length, 1);
  assert.throws(() => cardsFromFile("s.json", "{}"));
});
test("Eleven v3 requests use only the settings v3 accepts", () => {
  const body = requestBody("hola", { lang: "es-ES", rate: 1.1, model: "eleven_v3" });
  assert.deepEqual(body.voice_settings, { stability: 0.5, similarity_boost: 0.75 });
  assert.equal(body.language_code, undefined);
});
