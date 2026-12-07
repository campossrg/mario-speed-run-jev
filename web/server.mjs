import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createJevHandler } from "./jev.mjs";

const assets = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/arcade.css", ["arcade.css", "text/css; charset=utf-8"]],
  ["/game.js", ["game.js", "text/javascript; charset=utf-8"]],
  ["/decisions.mjs", ["decisions.mjs", "text/javascript; charset=utf-8"]],
  ["/runs.mjs", ["runs.mjs", "text/javascript; charset=utf-8"]],
  ["/hud.mjs", ["hud.mjs", "text/javascript; charset=utf-8"]],
  ["/race-view.mjs", ["race-view.mjs", "text/javascript; charset=utf-8"]],
  ["/pkg/game.js", ["pkg/game.js", "text/javascript; charset=utf-8"]],
  ["/pkg/game_bg.wasm", ["pkg/game_bg.wasm", "application/wasm"]],
]);

const port = Number(process.env.PORT ?? 5173);
const handleJev = createJevHandler({ apiKey: process.env.TYPESAFE_API_KEY });
createServer(async (req, res) => {
  if (req.url === "/api/jev/decision") return handleJev(req, res);
  const sprite = /^\/assets\/sprites\/[a-z_0-9]+\.png$/.exec(req.url ?? "");
  const asset = sprite ? [req.url.slice(1), "image/png"] : assets.get(req.url);
  if (!asset || req.method !== "GET") {
    res.writeHead(404).end();
    return;
  }
  const [file, type] = asset;
  try {
    const body = await readFile(new URL(file, import.meta.url));
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" }).end(body);
  } catch (error) {
    const missing = error.code === "ENOENT";
    res.writeHead(missing ? 404 : 500).end(missing ? "Build the Wasm module first." : "Could not read the file.");
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`Open http://127.0.0.1:${port}/`);
});
