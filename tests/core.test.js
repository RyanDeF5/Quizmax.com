import test from "node:test";
import assert from "node:assert/strict";
import {
  parsePairs,
  fromNotes,
  grade,
  answerParts,
  shuffle,
  makeQuestion,
  validSet,
} from "../src/core.js";
import { seedSets } from "../src/seed.js";
test("seed library has valid sets, unique IDs, and the referenced Greek card", () => {
  assert.ok(seedSets.every(validSet));
  const cards = seedSets.flatMap((s) => s.cards);
  assert.equal(new Set(cards.map((c) => c.id)).size, cards.length);
  assert.equal(seedSets[0].cards.length, 38);
  assert.equal(seedSets[0].cards[3].term, "τούτου");
});
test("imports tab and colon separated terms and retains Greek diacritics", () => {
  const cards = parsePairs(
    "ταύτης\tof this one\nEnergy: capacity to do work\nIncomplete",
  );
  assert.deepEqual(
    cards.map((c) => [c.term, c.definition]),
    [
      ["ταύτης", "of this one"],
      ["Energy", "capacity to do work"],
    ],
  );
});
test("notes generate pairs or cloze cards without a remote model", () => {
  const notes = fromNotes(
    "Force is a push or pull.\nMass: amount of matter\nAcceleration changes the velocity of an object.",
  );
  assert.equal(notes.length, 3);
  assert.ok(
    notes.some((c) => c.term === "Force" && c.definition === "a push or pull"),
  );
});
test("grading supports accents, case, and explicit alternatives", () => {
  assert.ok(grade(" αὐτός ", "αὐτός"));
  assert.equal(grade("αυτος", "αὐτός"), false);
  assert.ok(grade("αυτος", "αὐτός", true));
  assert.ok(grade("an automobile", "a car; automobile", true));
  assert.equal(grade("", "car", true), false);
});
test("comma answers accept each part on its own when the set allows it", () => {
  assert.deepEqual(answerParts("big, large ,huge"), ["big", "large", "huge"]);
  assert.deepEqual(answerParts("1,000 years, a millennium"), ["1,000 years", "a millennium"]);
  // Off by default: a part alone is wrong.
  assert.equal(grade("big", "big, large"), false);
  assert.ok(grade("big", "big, large", false, true));
  assert.ok(grade("LARGE", "big, large", false, true));
  assert.ok(grade("large, big", "big, large", false, true));
  assert.ok(grade("big, large", "big, large", false, true));
  assert.equal(grade("big, small", "big, large", false, true), false);
  assert.equal(grade("bi", "big, large", false, true), false);
  assert.equal(grade("", "big, large", false, true), false);
  // Numbers keep their commas.
  assert.equal(grade("1", "1,000", false, true), false);
  // Works with flexible spelling.
  assert.ok(grade("αλφα", "ἄλφα, alpha", true, true));
  assert.equal(grade("αλφα", "ἄλφα, alpha", false, true), false);
});
test("ambiguous cards never compete against another valid answer", () => {
  const cards = [
    { term: "A", definition: "shared" },
    { term: "B", definition: "shared" },
    { term: "C", definition: "different" },
  ];
  const q = makeQuestion(cards[0], cards, "Multiple choice");
  assert.deepEqual(q.accepted, ["A", "B"]);
  assert.deepEqual([...q.choices].sort(), ["A", "C"]);
});
test("reversed prompts, true/false labels and single-card tests work", () => {
  const [c] = seedSets[0].cards;
  const q = makeQuestion(c, [c], "True / false", true);
  assert.equal(q.prompt, c.term);
  assert.deepEqual(q.choices, [c.definition]);
  assert.equal(q.truth, true);
});
test("shuffle keeps all input items and preserves the source order", () => {
  const a = [1, 2, 3, 4];
  assert.deepEqual(shuffle(a).sort(), a);
  assert.deepEqual(a, [1, 2, 3, 4]);
});
