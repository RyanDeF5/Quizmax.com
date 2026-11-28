import { prompts } from "../src/prompts.js";
export async function handleAI(body, env) {
  if (!env.OPENAI_API_KEY && !env.QUIZMAX_MODEL_URL)
    return {
      status: 503,
      data: { error: "No generation model is configured." },
    };
  const text = String(body.text || "").slice(0, 65000);

  if (!prompts[body.task] || !text.trim())
    return { status: 400, data: { error: "Study material required." } };
  try {
    const r = await fetch(
      env.QUIZMAX_MODEL_URL || "https://api.openai.com/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(env.OPENAI_API_KEY
            ? { Authorization: "Bearer " + env.OPENAI_API_KEY }
            : {}),
        },
        body: JSON.stringify({
          model: env.QUIZMAX_MODEL || "gpt-4o-mini",
          messages: [
            { role: "system", content: prompts[body.task] },
            { role: "user", content: text },
          ],
          response_format: { type: "json_object" },
        }),
      },
    );
    if (!r.ok) throw Error();
    return {
      status: 200,
      data: JSON.parse((await r.json()).choices[0].message.content),
    };
  } catch {
    return {
      status: 502,
      data: {
        error: "The generation service could not complete this request.",
      },
    };
  }
}
