// Office Open XML stores the document body in a ZIP member.
async function officeText(file) {
  const bytes = new Uint8Array(await file.arrayBuffer()),
    view = new DataView(bytes.buffer);
  const u16 = (i) => view.getUint16(i, true),
    u32 = (i) => view.getUint32(i, true);
  let end = bytes.length - 22;
  for (; end >= Math.max(0, bytes.length - 65557); end--)
    if (u32(end) === 0x06054b50) break;
  if (end < 0 || u32(end) !== 0x06054b50)
    throw Error("This document is not a valid DOCX file.");
  let at = u32(end + 16);
  for (let n = 0; n < u16(end + 10); n++) {
    if (u32(at) !== 0x02014b50) break;
    const length = u16(at + 28),
      name = new TextDecoder().decode(
        bytes.subarray(at + 46, at + 46 + length),
      ),
      size = u32(at + 20),
      offset = u32(at + 42),
      method = u16(at + 10);
    if (name === "word/document.xml") {
      if (u32(at + 24) > 12000000) throw Error("Choose a smaller document.");
      const start = offset + 30 + u16(offset + 26) + u16(offset + 28),
        compressed = bytes.slice(start, start + size);
      const xml =
        method === 0
          ? new TextDecoder().decode(compressed)
          : await new Response(
              new Blob([compressed])
                .stream()
                .pipeThrough(new DecompressionStream("deflate-raw")),
            ).text();
      const doc = new DOMParser().parseFromString(xml, "application/xml");
      return Array.from(doc.getElementsByTagNameNS("*", "p"), (p) =>
        Array.from(
          p.getElementsByTagNameNS("*", "t"),
          (n) => n.textContent,
        ).join(""),
      ).join("\n");
    }
    at += 46 + length + u16(at + 30) + u16(at + 32);
  }
  throw Error("No document text found.");
}
export async function documentText(file) {
  if (file.size > 16 * 1024 * 1024)
    throw Error("Choose a document smaller than 16 MB.");
  if (/\.docx$/i.test(file.name)) return officeText(file);
  if (/\.pdf$/i.test(file.name)) {
    if (location.protocol === "file:")
      throw Error(
        "Open Quizmax with its local server to read a PDF, or paste the text.",
      );
    const r = await fetch("/api/pdf", {
      method: "POST",
      headers: { "Content-Type": "application/pdf" },
      body: file,
    });
    if (!r.ok)
      throw Error(
        "PDF extraction needs the local PDF reader or a configured model. You can also paste text from the PDF.",
      );
    const { text } = await r.json();
    if (!text?.trim())
      throw Error(
        "This PDF has no readable text layer. Paste or transcribe its text.",
      );
    return text;
  }
  if (!/\.(txt|md|csv|tsv|srt|vtt)$/i.test(file.name))
    throw Error(
      "Choose a PDF, DOCX, plain text, Markdown, CSV, TSV or caption file.",
    );
  return file.text();
}
