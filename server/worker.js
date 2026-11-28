/* build.mjs embeds the compiled browser assets and model function in this module. */
export default {
  async fetch(request, env) {
    const url = new URL(request.url),
      p = url.pathname;
    if (!p.startsWith("/api/")) {
      const data = assets[p === "/" ? "/index.html" : p];
      return new Response(data || "Not found", {
        status: data ? 200 : 404,
        headers: {
          "Content-Type": p.endsWith(".css")
            ? "text/css"
            : p.endsWith(".js")
              ? "text/javascript"
              : "text/html;charset=utf-8",
          "Cache-Control": "no-cache",
        },
      });
    }
    const user = request.headers.get("oai-authenticated-user-id");
    if (!user) return new Response("Sign in required", { status: 401 });
    if (
      request.method !== "GET" &&
      request.headers.get("origin") &&
      request.headers.get("origin") !== url.origin
    )
      return new Response(null, { status: 403 });
    if (p === "/api/pdf" && request.method === "POST") {
      const r = await pdfText(await request.arrayBuffer(), env);
      return Response.json(r.data, { status: r.status });
    }
    if (p === "/api/transcribe" && request.method === "POST") {
      const r = await transcribe((await request.formData()).get("file"), env);
      return Response.json(r.data, { status: r.status });
    }
    if (p === "/api/generate" && request.method === "POST") {
      const r = await handleAI(await request.json(), env);
      return Response.json(r.data, { status: r.status });
    }
    if (!env.BUCKET)
      return Response.json({ error: "Storage unavailable" }, { status: 503 });
    const isLibrary = p === "/api/library";
    if (!isLibrary && !/^\/api\/rooms\/[a-zA-Z0-9-]{8,80}$/.test(p))
      return new Response(null, { status: 404 });
    const key = isLibrary ? "library/" + user : p.slice(5);
    if (request.method === "GET") {
      const obj = await env.BUCKET.get(key);
      return new Response(obj ? obj.body : "{}", {
        status: obj || isLibrary ? 200 : 404,
        headers: {
          "Content-Type": "application/json",
          ETag: obj?.etag || "empty",
          "Cache-Control": "no-store",
        },
      });
    }
    if (request.method !== "PUT") return new Response(null, { status: 405 });
    const match = request.headers.get("If-Match");
    if (!match) return new Response(null, { status: 428 });
    const data = await request.text();
    if (data.length > 24000000) return new Response(null, { status: 413 });
    try {
      JSON.parse(data);
    } catch {
      return new Response(null, { status: 400 });
    }
    const saved = await env.BUCKET.put(key, data, {
      onlyIf:
        match === "empty" ? { etagDoesNotMatch: "*" } : { etagMatches: match },
    });
    return Response.json({ ok: !!saved }, { status: saved ? 200 : 412 });
  },
};
