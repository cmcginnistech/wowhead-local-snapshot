import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { snapshotPage } from "./snapshot.js";

async function launchBrowser() {
  const attempts = [{ channel: "chrome" }, { channel: "msedge" }];
  let lastError = null;
  for (const attempt of attempts) {
    try {
      return await chromium.launch({
        ...attempt,
        headless: true,
        args: ["--disable-blink-features=AutomationControlled"],
      });
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(
    "Could not start Chrome or Edge. Install Google Chrome, then try again.\n" +
      (lastError ? lastError.message : ""),
  );
}

export async function capture(rawUrl, { snapshotsDir, onStatus } = {}) {
  const browser = await launchBrowser();
  try {
    const result = await snapshotPage(browser, rawUrl, { onStatus, fetchMode: "node" });
    fs.mkdirSync(snapshotsDir, { recursive: true });
    const filePath = path.join(snapshotsDir, result.fileName);
    fs.writeFileSync(filePath, result.html, "utf8");
    return {
      fileName: result.fileName,
      filePath,
      title: result.title,
      bytes: result.bytes,
      tooltips: result.tooltips,
      links: result.links,
      sourceUrl: result.sourceUrl,
    };
  } finally {
    await browser.close();
  }
}
