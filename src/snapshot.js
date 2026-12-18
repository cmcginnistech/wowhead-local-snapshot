import { fetchTooltips } from "./tooltips.js";
import { installSnapshot, loadTooltipsInPage } from "./in-page.js";
import { LOCAL_CSS, RUNTIME_SCRIPT } from "./runtime.js";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const ALLOWED_HOST = /(^|\.)wowhead\.com$|(^|\.)zamimg\.com$|(^|\.)typekit\.net$|(^|\.)googleapis\.com$|(^|\.)gstatic\.com$/i;

export function assertWowheadUrl(raw) {
  let url;
  try {
    url = new URL(String(raw || "").trim());
  } catch {
    throw new Error("Enter a full Wowhead link, including https://.");
  }
  if (url.protocol !== "https:") {
    throw new Error("Only https Wowhead links are supported.");
  }
  if (!/(^|\.)wowhead\.com$/i.test(url.hostname)) {
    throw new Error("That link is not on wowhead.com.");
  }
  return url;
}

function resolveDataEnv(url, reported) {
  const pathname = url.pathname.toLowerCase();
  if (pathname.startsWith("/forever") || pathname.startsWith("/classicplus") || pathname.startsWith("/classic-plus")) return 16;
  if (pathname.startsWith("/mists") || pathname.startsWith("/mop")) return 15;
  if (pathname.startsWith("/cata")) return 11;
  if (pathname.startsWith("/wotlk") || pathname.startsWith("/wrath")) return 8;
  if (pathname.startsWith("/tbc")) return 5;
  if (pathname.startsWith("/classic")) return 4;
  if (pathname.startsWith("/ptr")) return 2;
  return reported || 1;
}

function slugFromUrl(url) {
  const stem = url.pathname
    .replace(/^\/+|\/+$/g, "")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 90) || "page";
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+$/, "").replace("T", "-");
  return `${stem}-${stamp}.html`;
}

function allowedHost(hostname) {
  return ALLOWED_HOST.test(hostname);
}

function preparePage() {
  const savedAt = new Date().toLocaleString();

  const junkSelector = [
    "script",
    "noscript",
    "iframe",
    "object",
    "embed",
    "#onetrust-consent-sdk",
    "#onetrust-style",
    "#newsletter-cta-wrapper",
    "#zul-bar",
    "#zaf-skin",
    "#adl-ad-report-modal",
    ".notifications-dialog",
    ".skin-wrapper",
    ".wh-twitch",
    ".htlad",
    ".tude-ads",
    ".htl-ad",
    ".injected-ad-container",
    ".injected-container",
    ".zaf-block",
    '[id^="google_ads"]',
    '[id^="adl-"]',
    '[id^="google_ads_iframe"]',
  ].join(",");

  function isStyleHost(hostname) {
    return /(^|\.)zamimg\.com$|(^|\.)typekit\.net$|(^|\.)googleapis\.com$|(^|\.)gstatic\.com$/i.test(hostname);
  }

  function isJunkStyle(style) {
    const id = (style.id || "").toLowerCase();
    const sample = (style.textContent || "").slice(0, 700).toLowerCase();
    if (!sample.trim()) return true;
    if (/onetrust|cnx|adl|ad-clip|connatix/.test(id)) return true;
    return /onetrust|htlad|tude-|adbanner|connatix|injected-ad|google_ads|fundingchoices/.test(sample);
  }

  document.querySelectorAll("iframe").forEach((frame) => {
    const src = frame.getAttribute("src") || "";
    if (/youtube\.com|youtu\.be|vimeo\.com|twitch\.tv/.test(src)) {
      const paragraph = document.createElement("p");
      paragraph.className = "snapshot-video-link";
      const link = document.createElement("a");
      try {
        link.href = new URL(src, location.href).href;
      } catch {
        link.href = src;
      }
      link.textContent = "Open embedded video";
      link.target = "_blank";
      link.rel = "noreferrer noopener";
      paragraph.append(link);
      frame.replaceWith(paragraph);
      return;
    }
    frame.remove();
  });

  document.querySelectorAll(junkSelector).forEach((node) => node.remove());

  document.querySelectorAll(".wowhead-tooltip").forEach((node) => {
    if (!node.closest("#guide-body, .guide-content")) node.remove();
  });

  document.querySelectorAll(".rail-track").forEach((node) => node.remove());
  document.querySelectorAll(".blocks").forEach((node) => {
    if (!node.children.length && !(node.innerText || "").trim()) node.remove();
  });
  document.querySelectorAll("#premium-house-block, .house-cta-container, .house-cta-horizontal").forEach((node) => node.remove());
  document.querySelectorAll(".sidebar-wrapper").forEach((node) => {
    const text = (node.innerText || "").replace(/\s+/g, " ").trim();
    if (text.length < 40 || /report ad|remove all ads/i.test(text)) node.remove();
  });

  document.querySelectorAll("style").forEach((style) => {
    if (isJunkStyle(style)) style.remove();
  });

  const seenSheets = new Set();
  document.querySelectorAll("link").forEach((link) => {
    const rel = (link.getAttribute("rel") || "").toLowerCase();
    const href = link.href || link.getAttribute("href") || "";
    let host = "";
    try {
      host = new URL(href, location.href).hostname;
    } catch {
      host = "";
    }
    const keepIcon = rel === "icon" || rel === "shortcut icon" || rel.includes("apple-touch-icon");
    if (keepIcon) return;
    const styleHost = isStyleHost(host);
    if (rel === "stylesheet" && styleHost) {
      const absolute = new URL(href, location.href).href;
      if (seenSheets.has(absolute)) {
        link.remove();
        return;
      }
      seenSheets.add(absolute);
      link.href = absolute;
      return;
    }
    if ((rel.includes("preload") || rel === "prefetch") && link.getAttribute("as") === "style" && styleHost) {
      link.rel = "stylesheet";
      link.removeAttribute("as");
      const absolute = new URL(href, location.href).href;
      if (seenSheets.has(absolute)) {
        link.remove();
        return;
      }
      seenSheets.add(absolute);
      link.href = absolute;
      return;
    }
    link.remove();
  });

  document.querySelectorAll("meta[http-equiv]").forEach((meta) => {
    if ((meta.httpEquiv || "").toLowerCase() !== "content-type") meta.remove();
  });
  document.querySelectorAll("base").forEach((node) => node.remove());

  const comments = [];
  const walker = document.createTreeWalker(document, NodeFilter.SHOW_COMMENT);
  while (walker.nextNode()) comments.push(walker.currentNode);
  comments.forEach((comment) => {
    const text = comment.textContent || "";
    if (text.length > 180 || /ad|script|gpt|onetrust|prebid/i.test(text)) comment.remove();
  });

  const pageUrl = location.href;
  document.querySelectorAll("*").forEach((element) => {
    for (const attr of [...element.attributes]) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || name === "ping") element.removeAttribute(attr.name);
      if ((name === "href" || name === "src") && /^\s*javascript:/i.test(attr.value)) {
        element.setAttribute(attr.name, "#");
      }
    }
    for (const name of ["href", "src", "poster"]) {
      const value = element.getAttribute(name);
      if (!value || value.startsWith("data:") || value.startsWith("blob:") || value.startsWith("#")) continue;
      try {
        element.setAttribute(name, new URL(value, pageUrl).href);
      } catch {
        // Leave values that are not URLs.
      }
    }
    const srcset = element.getAttribute("srcset");
    if (srcset) {
      const rewritten = srcset
        .split(",")
        .map((part) => {
          const bits = part.trim().split(/\s+/);
          if (!bits[0] || bits[0].startsWith("data:")) return part.trim();
          try {
            bits[0] = new URL(bits[0], pageUrl).href;
          } catch {
            return part.trim();
          }
          return bits.join(" ");
        })
        .join(", ");
      element.setAttribute("srcset", rewritten);
    }
    const style = element.getAttribute("style");
    if (style && style.includes("url(")) {
      element.setAttribute(
        "style",
        style.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (match, quote, raw) => {
          if (!raw || raw.startsWith("data:") || raw.startsWith("blob:")) return match;
          try {
            return `url("${new URL(raw, pageUrl).href}")`;
          } catch {
            return match;
          }
        }),
      );
    }
  });

  document.querySelectorAll(".gear-planner-markup").forEach((node) => {
    const text = (node.innerText || "").replace(/\s+/g, " ").trim();
    const filled = node.querySelector(".wow-gear-slot-icon, .gear-planner-slots-wrapper a, section.gear-planner");
    if (text || filled) return;
    const parent = node.parentElement;
    node.remove();
    if (parent && parent.classList.contains("wh-center") && !(parent.innerText || "").replace(/\s+/g, "").trim()) {
      parent.remove();
    }
  });

  document.querySelectorAll(".tabs-wrapper").forEach((wrapper) => {
    const contents = wrapper.querySelector(":scope > .tabbed-contents");
    if (!contents) return;
    const panels = [...contents.children];
    if (!panels.length) return;
    const buttons = [...wrapper.querySelectorAll(":scope > .tabs-mount .tabs > button, :scope > .tabs-mount .tabs > a")];
    if (!buttons.length) {
      const anyShown = panels.some((panel) => panel.style.display !== "none");
      if (!anyShown) {
        panels.forEach((panel) => {
          panel.style.display = "block";
        });
      }
      return;
    }
    let selected = buttons.findIndex(
      (button) => button.getAttribute("aria-selected") === "true" || button.hasAttribute("data-selected"),
    );
    if (selected < 0) selected = 0;
    panels.forEach((panel, index) => {
      panel.style.display = index === selected ? "block" : "none";
    });
  });

  document.querySelectorAll("section.gear-planner").forEach((section) => {
    section.setAttribute("data-tab", "gear");
    const content = section.querySelector(":scope > .gear-planner-content");
    if (content) {
      [...content.children].forEach((child) => {
        child.style.display = child.classList.contains("gear-planner-slots-wrapper") ? "block" : "none";
      });
    }
    const nav = section.querySelector(":scope > .gear-planner-tabbed-nav, :scope > .wh-tabs");
    if (!nav) return;
    [...nav.querySelectorAll("button")].forEach((button) => {
      const name = (button.getAttribute("aria-label") || button.textContent || "").trim().toLowerCase();
      const on = name === "gear";
      button.setAttribute("aria-selected", on ? "true" : "false");
      if (on) button.setAttribute("data-active", "true");
      else button.removeAttribute("data-active");
    });
  });

  const typePattern = /(?:^|[/?&=])(item|spell|npc|quest|object|itemset|currency|achievement|faction|title|zone|skill)=(\d+)/i;
  const typeNames = ["item", "spell", "npc", "quest", "object", "itemset", "currency", "achievement", "faction", "title", "zone", "skill"];
  const targets = [];
  const seenKeys = new Set();

  document.querySelectorAll("a[href], [data-wowhead]").forEach((anchor) => {
    if (anchor.tagName !== "A") return;
    const href = anchor.getAttribute("href") || "";
    const params = new URLSearchParams((anchor.getAttribute("data-wowhead") || "").replace(/^\?/, "").replace(/;/g, "&"));
    let type = null;
    let id = null;
    for (const key of [...params.keys()]) {
      const lower = key.toLowerCase();
      if (typeNames.includes(lower) && /^\d+$/.test(params.get(key) || "")) {
        type = lower;
        id = params.get(key);
        params.delete(key);
        break;
      }
    }
    if (!type) {
      const match = href.match(typePattern);
      if (match) {
        type = match[1].toLowerCase();
        id = match[2];
      }
    }
    if (!type || !id || id === "0") return;
    for (const key of [...params.keys()]) {
      if (["domain", "dataenv", "locale"].includes(key.toLowerCase())) params.delete(key);
    }
    const extras = [...params.entries()]
      .filter(([key, value]) => key && value)
      .sort(([a], [b]) => a.localeCompare(b));
    const extraQuery = extras.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&");
    const key = `${type}:${id}${extraQuery ? `?${extraQuery}` : ""}`;
    anchor.setAttribute("data-snapshot-tip", key);
    if (seenKeys.has(key) || targets.length >= 800) return;
    seenKeys.add(key);
    targets.push({ key, type, id, extraQuery });
  });

  document.body.classList.remove("has-ads", "has-rail", "skinned");
  document.body.classList.add("snapshot-local");
  document.body.style.removeProperty("overflow");
  document.body.style.removeProperty("padding-top");
  document.body.style.removeProperty("padding-bottom");
  document.documentElement.style.removeProperty("overflow");

  const banner = document.createElement("div");
  banner.className = "snapshot-banner";
  banner.innerHTML =
    '<strong>Local Wowhead snapshot.</strong>' +
    "<span>Ads and Wowhead scripts are removed. Tabs still switch, and item tooltips are saved in this file.</span>" +
    '<a id="snapshot-source" target="_blank" rel="noreferrer noopener"></a>' +
    `<span>Saved ${savedAt}.</span>` +
    '<span class="snapshot-tip-count" data-count="__TIP_COUNT__"></span>';
  const source = banner.querySelector("#snapshot-source");
  source.href = pageUrl;
  source.textContent = "Original page";
  document.body.prepend(banner);

  let dataEnv = 1;
  let locale = 0;
  try {
    if (window.WH && typeof WH.getDataEnv === "function") dataEnv = WH.getDataEnv();
  } catch {
    dataEnv = 1;
  }
  try {
    if (window.Locale && typeof Locale.getId === "function") locale = Locale.getId();
  } catch {
    locale = 0;
  }

  const textRoot = document.querySelector("#guide-body, #main-contents, #main");
  return {
    title: document.title,
    dataEnv,
    locale,
    targets,
    textLength: textRoot ? (textRoot.innerText || "").trim().length : 0,
  };
}

export async function snapshotPage(browser, rawUrl, { onStatus, fetchMode = "node" } = {}) {
  const pageUrl = assertWowheadUrl(rawUrl);
  onStatus?.("Opening the page in Chrome");

  const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      userAgent: USER_AGENT,
      locale: "en-US",
      bypassCSP: true,
      serviceWorkers: "block",
    });
  try {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    });
    const page = await context.newPage();
    await page.route("**/*", (route) => {
      const raw = route.request().url();
      if (raw.startsWith("data:") || raw.startsWith("blob:")) return route.continue();
      let hostname = "";
      try {
        hostname = new URL(raw).hostname;
      } catch {
        return route.abort();
      }
      if (allowedHost(hostname)) return route.continue();
      const type = route.request().resourceType();
      if (type === "image" || type === "media" || type === "font") return route.continue();
      return route.abort();
    });

    await page.goto(pageUrl.href, { waitUntil: "domcontentloaded", timeout: 60000 });
    onStatus?.("Waiting for the article to finish rendering");
    await page.waitForFunction(() => {
      const main = document.querySelector("#guide-body, #main-contents, #main, article");
      return main && (main.innerText || "").trim().length > 180;
    }, { timeout: 45000 });
    await page.waitForSelector('.gear-planner-slots-wrapper a, #guide-body a[href*="item="], #main-contents a[href*="item="]', {
      timeout: 20000,
    }).catch(() => {});
    await page.evaluate(async () => {
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const height = Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
      for (let y = 0; y < height; y += 1400) {
        window.scrollTo(0, y);
        await wait(120);
      }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(800);
    onStatus?.("Opening each gear tab so hidden sets are included");
    await page.evaluate(async () => {
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const fire = (button) => {
        const propsKey = Object.keys(button).find((key) => key.startsWith("__reactProps"));
        const onClick = propsKey && button[propsKey] && button[propsKey].onClick;
        if (typeof onClick === "function") {
          try {
            onClick({
              preventDefault() {},
              stopPropagation() {},
              target: button,
              currentTarget: button,
              nativeEvent: new MouseEvent("click"),
            });
          } catch {
            // One widget rejecting the click should not stop the snapshot.
          }
        }
        button.click();
      };
      const buttonSelector = [
        ".tabs-wrapper > .tabs-mount .tabs > button",
        "section.gear-planner > .wh-tabs > button",
        "section.gear-planner > .gear-planner-tabbed-nav > button",
      ].join(", ");
      for (let pass = 0; pass < 2; pass += 1) {
        for (const button of [...document.querySelectorAll(buttonSelector)]) {
          fire(button);
          await wait(60);
        }
      }
      for (const group of document.querySelectorAll(".tabs-wrapper, section.gear-planner")) {
        const first = group.querySelector(
          ":scope > .tabs-mount .tabs > button, :scope > .wh-tabs > button, :scope > .gear-planner-tabbed-nav > button",
        );
        if (!first) continue;
        fire(first);
        await wait(40);
      }
      window.scrollTo(0, 0);
    });

    onStatus?.("Removing ads and scripts");
    const meta = await page.evaluate(preparePage);
    if (!meta || meta.textLength < 180) {
      throw new Error("The page opened, but the article text was missing. Wowhead may have blocked the automated browser. Try again.");
    }
    let html;
    let tipCount;
    if (fetchMode === "page") {
      const dataEnv = resolveDataEnv(pageUrl, meta.dataEnv);
      onStatus?.(`Fetching tooltips for ${meta.targets.length} unique links`);
      const tooltips = await page.evaluate(loadTooltipsInPage, {
        targets: meta.targets,
        dataEnv,
        locale: meta.locale,
      });
      tipCount = Object.keys(tooltips).length;
      onStatus?.(`Saved ${tipCount} of ${meta.targets.length} item tooltips`);
      await page.evaluate(installSnapshot, {
        tooltips,
        css: LOCAL_CSS,
        runtime: RUNTIME_SCRIPT,
      });
      html = await page.content();
    } else {
      html = await page.content();
      const dataEnv = resolveDataEnv(pageUrl, meta.dataEnv);
      onStatus?.(`Fetching tooltips for ${meta.targets.length} unique links`);
      const tooltips = await fetchTooltips(meta.targets, {
        dataEnv,
        locale: meta.locale,
        pageUrl: pageUrl.href,
        onStatus,
      });
      const tooltipJson = JSON.stringify(tooltips).replace(/</g, "\\u003c");
      tipCount = Object.keys(tooltips).length;
      const tipLabel = tipCount === 1 ? "1 item tooltip saved in this file." : `${tipCount} item tooltips saved in this file.`;
      html = html.replace('data-count="__TIP_COUNT__">', `data-count="${tipCount}">${tipLabel}`);
      const localStyle = `<style id="snapshot-local-css">\n${LOCAL_CSS}\n</style>\n`;
      const headEnd = html.lastIndexOf("</head>");
      if (headEnd !== -1) html = html.slice(0, headEnd) + localStyle + html.slice(headEnd);
      const injection =
        `<script type="application/json" id="snapshot-tooltips">${tooltipJson}</script>\n` +
        `<script>\n${RUNTIME_SCRIPT}\n</script>\n`;
      const bodyEnd = html.lastIndexOf("</body>");
      html = bodyEnd === -1 ? html + injection : html.slice(0, bodyEnd) + injection + html.slice(bodyEnd);
    }

    const fileName = slugFromUrl(pageUrl);
    onStatus?.("Saved the page");
    return {
      html,
      fileName,
      title: meta.title,
      bytes: new TextEncoder().encode(html).byteLength,
      tooltips: tipCount,
      links: meta.targets.length,
      sourceUrl: pageUrl.href,
    };
  } finally {
    await context.close();
  }
}
