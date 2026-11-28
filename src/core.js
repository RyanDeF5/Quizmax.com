export const id = () => crypto.randomUUID();
export function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export function parsePairs(text, delimiter = "auto") {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const separator =
        delimiter === "auto" ? /\t|\s+[—–-]\s+|:\s+|\s*\|\s*/ : delimiter;
      const [term, ...rest] = line.split(separator);
      return {
        id: id(),
        term: term.trim(),
        definition: rest
          .join(typeof separator === "string" ? separator : " ")
          .trim(),
      };
    })
    .filter((c) => c.term && c.definition);
}
export function fromNotes(text) {
  const pairs = parsePairs(text);
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/u)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const sentence of sentences) {
    if (parsePairs(sentence).length) continue;
    const match = sentence.match(
      /^(.{2,85}?)\s+(is|are|refers to|means|describes|consists of)\s+(.+)$/i,
    );
    if (match)
      pairs.push({
        id: id(),
        term: match[1],
        definition: match[3].replace(/\.$/, ""),
      });
    else if (sentence.split(/\s+/).length >= 5) {
      const word = sentence
        .match(/[\p{L}]{4,}/gu)
        ?.sort((a, b) => b.length - a.length)[0];
      if (word)
        pairs.push({
          id: id(),
          term: word,
          definition: sentence.replace(word, "_____"),
        });
    }
  }
  return pairs;
}
export function grade(value, answer, flexible = false) {
  const normalize = (s) =>
    s.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
  if (!flexible) return normalize(value) === normalize(answer);
  const soft = (s) =>
    normalize(s)
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/[^\p{L}\p{N}\s]/gu, "")
      .replace(/^(the|a|an)\s+/, "");
  return (
    !!soft(value) &&
    [answer, ...answer.split(/\s*;\s*/)].some((s) => soft(s) === soft(value))
  );
}
export function makeQuestion(card, cards, type, reverse = false) {
  const a = reverse ? "definition" : "term",
    p = reverse ? "term" : "definition";
  const correct = card[a],
    accepted = new Set(cards.filter((c) => c[p] === card[p]).map((c) => c[a]));
  const distractors = shuffle(
    [
      ...new Set([...(card.distractors || []), ...cards.map((c) => c[a])]),
    ].filter((v) => v && !accepted.has(v)),
  ).slice(0, 3);
  const displayed =
    type === "True / false" && distractors.length && Math.random() < 0.5
      ? distractors[0]
      : correct;
  return {
    card,
    prompt: card[p],
    correct,
    accepted: [...accepted],
    displayed,
    type,
    reverse,
    image: card[p + "Image"],
    choices: shuffle([correct, ...distractors]),
    truth: displayed === correct,
  };
}
export function speak(text, onEnd, rate = 1) {
  if (!globalThis.speechSynthesis) return false;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = /[\u0370-\u03ff\u1f00-\u1fff]/.test(text)
    ? "el-GR"
    : navigator.language || "en-US";
  utterance.rate = rate;
  utterance.onend = onEnd;
  utterance.onerror = onEnd;
  speechSynthesis.speak(utterance);
  return true;
}
export const emptyCard = () => ({ id: id(), term: "", definition: "" });
export function download(name, data, type = "application/json") {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = Object.assign(document.createElement("a"), {
    href: url,
    download: name,
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function fileData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
export { documentText as readFileText } from "./documents.js";
export const go = (path) => {
  location.hash = path;
};
export const routeFor = (section, value) =>
  "/" + section + "/" + encodeURIComponent(value);
export function validSet(s) {
  return (
    s &&
    typeof s.id === "string" &&
    typeof s.title === "string" &&
    Array.isArray(s.cards) &&
    s.cards.length > 0 &&
    new Set(s.cards.map((c) => c?.id)).size === s.cards.length &&
    (s.folder == null || typeof s.folder === "string") &&
    (s.description == null || typeof s.description === "string") &&
    (!s.diagram ||
      (typeof s.diagram.image === "string" &&
        Array.isArray(s.diagram.points) &&
        s.diagram.points.every(
          (p) =>
            p &&
            typeof p.id === "string" &&
            Number.isFinite(p.x) &&
            Number.isFinite(p.y),
        ))) &&
    s.cards.every(
      (c) =>
        c &&
        typeof c.id === "string" &&
        (!c.distractors ||
          (Array.isArray(c.distractors) &&
            c.distractors.every((d) => typeof d === "string"))) &&
        typeof c.term === "string" &&
        typeof c.definition === "string" &&
        c.term.trim() &&
        c.definition.trim(),
    )
  );
}
