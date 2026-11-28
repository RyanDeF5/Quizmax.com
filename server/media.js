export async function transcribe(file, env) {
  if (!env.OPENAI_API_KEY)
    return {
      status: 503,
      data: {
        error:
          "A transcription service has not been configured. Add a transcript or use live captions.",
      },
    };
  const form = new FormData();
  form.append("file", file, file.name || "lecture.webm");
  form.append("model", env.QUIZMAX_TRANSCRIPTION_MODEL || "gpt-transcribe");
  try {
    const r = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: "Bearer " + env.OPENAI_API_KEY },
      body: form,
    });
    if (!r.ok) throw Error();
    return { status: 200, data: await r.json() };
  } catch {
    return {
      status: 502,
      data: { error: "The transcription service could not read this audio." },
    };
  }
}
export async function pdfText(buffer, env) {
  if (!env.OPENAI_API_KEY)
    return { status: 503, data: { error: "A PDF reader is unavailable." } };
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 16384)
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
  try {
    const r = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + env.OPENAI_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: env.QUIZMAX_PDF_MODEL || "gpt-4o-mini",
        input: [
          {
            role: "user",
            content: [
              {
                type: "input_file",
                filename: "notes.pdf",
                file_data: "data:application/pdf;base64," + btoa(binary),
              },
              {
                type: "input_text",
                text: "Extract the readable study material and preserve headings. Return only the document text.",
              },
            ],
          },
        ],
      }),
    });
    if (!r.ok) throw Error();
    const payload = await r.json();
    return {
      status: 200,
      data: {
        text: payload.output
          .flatMap((i) => i.content || [])
          .filter((c) => c.type === "output_text")
          .map((c) => c.text)
          .join("\n"),
      },
    };
  } catch {
    return { status: 502, data: { error: "PDF could not be read." } };
  }
}
