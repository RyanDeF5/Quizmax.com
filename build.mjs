import * as esbuild from "esbuild";
import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { localApi } from "./server/local.js";
// Local settings (AI server, ElevenLabs key) live in .env.local, never in git.
for (const file of [".env.local", ".env"])
  try {
    process.loadEnvFile(file);
  } catch {}
await mkdir("dist", { recursive: true });
await esbuild.build({
  entryPoints: ["src/main.jsx"],
  bundle: true,
  minify: true,
  outfile: "dist/app.js",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  legalComments: "eof",
  loader: { ".woff2": "dataurl" },
});
await copyFile("index.html", "dist/index.html");
const assets = {};
for (const name of ["index.html", "app.js", "app.css"])
  assets["/" + name] = await readFile("dist/" + name, "utf8");
const version = createHash("sha256")
  .update(assets["/app.js"] + assets["/app.css"])
  .digest("hex")
  .slice(0, 12);
assets["/sw.js"] =
  `const cacheName='quizmax-${version}';self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(['./','./app.js','./app.css'])).then(()=>self.skipWaiting())));self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('quizmax-')&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));self.addEventListener('fetch',e=>{let u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api/'))return;e.respondWith(fetch(e.request).catch(()=>caches.match(e.request.mode==='navigate'?'./':e.request)));});`;
await writeFile("dist/sw.js", assets["/sw.js"]);
const standalone = assets["/index.html"]
  .replace(
    /<link\s+rel="stylesheet"\s+href="\.\/app\.css"\s*\/?>/,
    () => "<style>" + assets["/app.css"] + "</style>",
  )
  .replace(
    '<script defer src="./app.js"></script>',
    () =>
      "<script>" +
      assets["/app.js"].replace(/<\/script/gi, "<\\/script") +
      "</script>",
  );
await writeFile("dist/Quizmax.html", standalone);
await mkdir("dist/server", { recursive: true });
await mkdir("dist/.openai", { recursive: true });
await writeFile(
  "dist/server/index.js",
  "const assets=" +
    JSON.stringify(assets) +
    ";\n" +
    (await readFile("server/media.js", "utf8")).replaceAll(
      "export async",
      "async",
    ) +
    "\n" +
    (await readFile("src/prompts.js", "utf8")).replace(
      "export const",
      "const",
    ) +
    "\n" +
    (await readFile("server/model.js", "utf8"))
      .replace(/^import[^;]*;/, "")
      .replace("export async", "async") +
    "\n" +
    (await readFile("server/worker.js", "utf8")),
);
await copyFile(".openai/hosting.json", "dist/.openai/hosting.json");
if (process.argv.includes("--serve")) {
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, "http://localhost").pathname;
      if (path.startsWith("/api/")) return await localApi(req, res, path);
      const data = assets[path === "/" ? "/index.html" : path];
      res.writeHead(data ? 200 : 404, {
        // Always revalidate so a restart is picked up on the next reload.
        "Cache-Control": "no-cache",
        "Content-Type": path.endsWith(".js")
          ? "text/javascript"
          : path.endsWith(".css")
            ? "text/css"
            : "text/html",
      });
      res.end(data || "Not found");
    } catch (e) {
      res.writeHead(500);
      res.end("Request failed");
    }
  });
  server.listen(Number(process.env.PORT || 4173), "127.0.0.1", () =>
    console.log("Quizmax at http://127.0.0.1:" + server.address().port),
  );
}
