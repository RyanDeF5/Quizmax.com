import { prompts } from "../src/prompts.js";
// Runs one study-material task on the configured chat model: a local
// OpenAI-compatible server (QUIZMAX_AI_URL, e.g. LM Studio) or OpenAI.
// build.mjs inlines this file into the hosted worker, so it keeps a single
// export and no other imports.
const creative = { planSet: 0.3, createSet: 0.3, reviseSet: 0.3, grade: 0, sentences: 0.9, sentencesLanguage: 0.9, podcast: 0.8, explain: 0.5, define: 0.4 };
function readJson(raw) {
  const text = String(raw || "")
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, "");
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{"),
      end = text.lastIndexOf("}");
    return JSON.parse(text.slice(start, end + 1));
  }
}
export async function handleAI(body, env) {
  const local = String(env.QUIZMAX_AI_URL || "").replace(/\/+$/, "");
  if (!local && !env.OPENAI_API_KEY && !env.QUIZMAX_MODEL_URL)
    return {
      status: 503,
      data: { error: "No generation model is configured." },
    };
  const text = String(body.text || "").slice(0, 65000);

  // Prompts edited on the Settings page replace the built-in ones.
  const instruction = env.prompts?.[body.task] || prompts[body.task];
  if (!instruction || !text.trim())
    return { status: 400, data: { error: "Study material required." } };
  try {
    const r = await fetch(
      local
        ? local + "/chat/completions"
        : env.QUIZMAX_MODEL_URL || "https://api.openai.com/v1/chat/completions",
      {
        method: "POST",
        signal: AbortSignal.timeout(180000),
        headers: {
          "Content-Type": "application/json",
          ...(env.OPENAI_API_KEY && !local
            ? { Authorization: "Bearer " + env.OPENAI_API_KEY }
            : {}),
        },
        body: JSON.stringify({
          model: env.QUIZMAX_AI_MODEL || env.QUIZMAX_MODEL || "gpt-4o-mini",
          messages: [
            {
              role: "system",
              content:
                instruction +
                " Reply with the JSON object only, no commentary or code fences.",
            },
            { role: "user", content: text },
          ],
          temperature: creative[body.task] ?? 0.3,
          // LM Studio rejects json_object; its replies are parsed leniently.
          ...(local ? {} : { response_format: { type: "json_object" } }),
        }),
      },
    );
    if (!r.ok) throw Error();
    let data = readJson((await r.json()).choices[0].message.content);
    // Local models sometimes reply with the bare list; wrap it in the field
    // each task's caller reads.
    if (Array.isArray(data))
      data = {
        [{ planSet: "terms", podcast: "lines", sentences: "sentences", sentencesLanguage: "sentences", define: "definitions", grade: "accepted" }[body.task] ||
        "cards"]: data,
      };
    return { status: 200, data };
  } catch {
    return {
      status: 502,
      data: {
        error: "The AI model could not complete this request. Try again.",
      },
    };
  }
}
