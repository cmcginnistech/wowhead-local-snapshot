import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { capture } from "./capture.js";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(rootDir, "public");
const snapshotsDir = path.join(rootDir, "snapshots");
const port = Number(process.env.PORT) || 4173;
const host = "127.0.0.1";

let capturing = false;

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  response.end(body);
}

function listSnapshots() {
  fs.mkdirSync(snapshotsDir, { recursive: true });
  return fs
    .readdirSync(snapshotsDir)
    .filter((name) => name.toLowerCase().endsWith(".html"))
    .map((name) => {
      const stat = fs.statSync(path.join(snapshotsDir, name));
      return { name, bytes: stat.size, mtime: stat.mtime.toISOString() };
    })
    .sort((left, right) => right.mtime.localeCompare(left.mtime));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > 100_000) {
        reject(new Error("Request is too large."));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

function safeSnapshotPath(name) {
  const base = path.basename(name);
  if (base !== name || !base.toLowerCase().endsWith(".html")) return null;
  const full = path.resolve(snapshotsDir, base);
  const relative = path.relative(snapshotsDir, full);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return null;
  return full;
}

function contentType(filePath) {
  switch (path.extname(filePath).toLowerCase()) {
    case ".html":
      return "text/html; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".js":
      return "text/javascript; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    case ".png":
      return "image/png";
    default:
      return "application/octet-stream";
  }
}

function serveFile(response, filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }
  const body = fs.readFileSync(filePath);
  response.writeHead(200, {
    "Content-Type": contentType(filePath),
    "Content-Length": body.length,
    "Cache-Control": "no-store",
  });
  response.end(body);
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url || "/", `http://${host}`);

  if (request.method === "GET" && url.pathname === "/api/snapshots") {
    sendJson(response, 200, { snapshotsDir, snapshots: listSnapshots() });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/snapshot") {
    if (capturing) {
      sendJson(response, 409, { error: "A snapshot is already running. Wait for it to finish." });
      return;
    }
    capturing = true;
    try {
      const raw = await readBody(request);
      const payload = raw ? JSON.parse(raw) : {};
      const logs = [];
      const result = await capture(payload.url, {
        snapshotsDir,
        onStatus: (message) => {
          logs.push(message);
          console.log(message);
        },
      });
      sendJson(response, 200, {
        ...result,
        openUrl: `/files/${encodeURIComponent(result.fileName)}`,
        logs,
      });
    } catch (error) {
      const message = error instanceof SyntaxError ? "The request was not valid." : error.message || "Snapshot failed.";
      sendJson(response, 400, { error: message });
    } finally {
      capturing = false;
    }
    return;
  }

  if (request.method === "GET" && url.pathname.startsWith("/files/")) {
    const name = decodeURIComponent(url.pathname.slice("/files/".length));
    const filePath = safeSnapshotPath(name);
    if (!filePath) {
      response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Bad file name");
      return;
    }
    serveFile(response, filePath);
    return;
  }

  if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
    serveFile(response, path.join(publicDir, "index.html"));
    return;
  }

  response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  response.end("Not found");
});

server.listen(port, host, () => {
  const address = `http://${host}:${port}`;
  console.log(`Wowhead snapshot app: ${address}`);
  console.log(`Saved pages: ${snapshotsDir}`);
  if (process.env.OPEN_BROWSER === "1") {
    spawn("cmd", ["/c", "start", "", address], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  }
});
