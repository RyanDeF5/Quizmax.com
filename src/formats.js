// Pure import/export formats, shared by the UI and the tests.
export const slug = (title) =>
  (title || "set")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase() || "set";
const oneLine = (s) => String(s ?? "").replace(/\r?\n/g, " ");
const csvCell = (s) =>
  /[",\r\n]/.test(s)
    ? '"' + String(s).replace(/"/g, '""') + '"'
    : String(s ?? "");

export function setAsText(set) {
  return set.cards
    .map((c) => oneLine(c.term) + "\t" + oneLine(c.definition))
    .join("\n");
}
export function setAsCSV(set) {
  return set.cards
    .map((c) => csvCell(c.term) + "," + csvCell(c.definition))
    .join("\r\n");
}
// RFC 4180 CSV: quoted cells may hold commas, quotes ("") and line breaks.
export function parseCSV(text) {
  const rows = [];
  let row = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') ((cell += '"'), i++);
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === ",") (row.push(cell), (cell = ""));
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      (row.push(cell), rows.push(row), (row = []), (cell = ""));
    } else cell += ch;
  }
  if (cell || row.length) (row.push(cell), rows.push(row));
  return rows;
}

const separators = {
  between: { tab: "\t", comma: ",", dash: " - ", colon: ":" },
  rows: { line: "\n", semicolon: ";" },
};
// Quizlet-style import: split rows, then split each row once into term and
// definition. Comma uses CSV rules so quoted commas survive.
export function parseImport(text, between = "tab", rows = "line", custom = {}) {
  const b =
      between === "custom" ? custom.between || "" : separators.between[between],
    r = rows === "custom" ? custom.rows || "" : separators.rows[rows];
  if (!b || !r) return [];
  if (between === "comma" && rows === "line")
    return parseCSV(text)
      .map(([term = "", ...rest]) => ({
        term: term.trim(),
        definition: rest.join(",").trim(),
      }))
      .filter((c) => c.term && c.definition);
  return text
    .split(r === "\n" ? /\r?\n/ : r)
    .map((line) => {
      const at = line.indexOf(b);
      return at < 0
        ? { term: "", definition: "" }
        : {
            term: line.slice(0, at).trim(),
            definition: line.slice(at + b.length).trim(),
          };
    })
    .filter((c) => c.term && c.definition);
}

// Cards from an uploaded file: a Quizmax set, an array of cards, CSV or text.
export function cardsFromFile(name, text) {
  if (/\.json$/i.test(name)) {
    const data = JSON.parse(text),
      list = Array.isArray(data) ? data : data?.cards;
    if (!Array.isArray(list)) throw Error("That JSON file has no cards in it.");
    return list
      .map((c) => ({
        ...c,
        term: String(c?.term ?? "").trim(),
        definition: String(c?.definition ?? "").trim(),
      }))
      .filter((c) => c.term && c.definition);
  }
  if (/\.csv$/i.test(name))
    return parseImport(text.replace(/^﻿/, ""), "comma", "line");
  const tabbed = parseImport(text, "tab", "line");
  return tabbed.length ? tabbed : parseImport(text, "dash", "line");
}
