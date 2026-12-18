import { launch } from "@cloudflare/playwright";
import { assertWowheadUrl, snapshotPage } from "./snapshot.js";

const FILE_NAME = /^[a-z0-9][a-z0-9-]{0,140}\.html$/i;

function json(payload, status = 200, extraHeaders) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

function readCookie(request, name) {
  const header = request.headers.get("cookie") || "";
  const match = header.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  if (!match) return "";
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return "";
  }
}

function authorized(request, env) {
  const expected = env.SNAPSHOT_TOKEN || "";
  if (!expected) return false;
  const header = request.headers.get("x-snapshot-token") || "";
  return header === expected || readCookie(request, "snapshot_token") === expected;
}

function sessionCookie(token) {
  return `snapshot_token=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`;
}

function friendlyError(error) {
  const message = error && error.message ? error.message : "Snapshot failed.";
  if (/429|browser time limit|rate limit/i.test(message)) {
    return "Today’s free browser time is used up (10 minutes). It resets at midnight UTC.";
  }
  return message;
}

async function listSnapshots(env) {
  const listed = await env.SNAPSHOTS.list();
  return listed.keys
    .filter((entry) => entry.name.endsWith(".html"))
    .map((entry) => ({
      name: entry.name,
      bytes: Number(entry.metadata?.bytes) || 0,
      mtime: entry.metadata?.savedAt || new Date(0).toISOString(),
    }))
    .sort((left, right) => right.mtime.localeCompare(left.mtime));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/session" && request.method === "POST") {
      let body = {};
      try {
        body = await request.json();
      } catch {
        body = {};
      }
      const token = String(body.token || "");
      if (!env.SNAPSHOT_TOKEN || token !== env.SNAPSHOT_TOKEN) {
        return json({ error: "That access passphrase is not right." }, 401);
      }
      return json({ ok: true }, 200, { "set-cookie": sessionCookie(token) });
    }

    if (url.pathname === "/api/snapshots" && request.method === "GET") {
      if (!authorized(request, env)) return json({ error: "Enter the access passphrase." }, 401);
      const snapshots = await listSnapshots(env);
      return json({ snapshots, snapshotsDir: "Cloudflare, on this account" });
    }

    if (url.pathname === "/api/snapshot" && request.method === "POST") {
      if (!authorized(request, env)) return json({ error: "Enter the access passphrase." }, 401);
      let body = {};
      try {
        body = await request.json();
      } catch {
        return json({ error: "Enter a full Wowhead link, including https://." }, 400);
      }
      try {
        assertWowheadUrl(body.url);
      } catch (error) {
        return json({ error: error.message }, 400);
      }

      let browser;
      try {
        browser = await launch(env.BROWSER);
        const result = await snapshotPage(browser, body.url, { fetchMode: "page" });
        const savedAt = new Date().toISOString();
        await env.SNAPSHOTS.put(result.fileName, result.html, {
          metadata: {
            bytes: String(result.bytes),
            savedAt,
            title: String(result.title || "").slice(0, 180),
            tooltips: String(result.tooltips),
          },
        });
        return json({
          fileName: result.fileName,
          title: result.title,
          bytes: result.bytes,
          tooltips: result.tooltips,
          links: result.links,
          sourceUrl: result.sourceUrl,
          openUrl: `/files/${encodeURIComponent(result.fileName)}`,
          filePath: result.fileName,
        });
      } catch (error) {
        return json({ error: friendlyError(error) }, 502);
      } finally {
        if (browser) await browser.close().catch(() => {});
      }
    }

    if (url.pathname.startsWith("/files/")) {
      if (!authorized(request, env)) return new Response("Enter the access passphrase on the app page first.", { status: 401 });
      const name = decodeURIComponent(url.pathname.slice("/files/".length));
      if (!FILE_NAME.test(name)) return new Response("Not found.", { status: 404 });
      const stored = await env.SNAPSHOTS.get(name, "text");
      if (stored === null) return new Response("Not found.", { status: 404 });
      return new Response(stored, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "private, max-age=3600",
        },
      });
    }

    return env.ASSETS.fetch(request);
  },
};
