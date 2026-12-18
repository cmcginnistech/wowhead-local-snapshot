const TYPE_PATH = {
  item: "item",
  spell: "spell",
  npc: "npc",
  quest: "quest",
  object: "object",
  itemset: "item-set",
  currency: "currency",
  achievement: "achievement",
  faction: "faction",
  title: "title",
  zone: "zone",
  skill: "skill",
};

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export function tooltipRequestUrl(target, dataEnv, locale) {
  const pathType = TYPE_PATH[target.type] || target.type;
  const params = new URLSearchParams(target.extraQuery || "");
  params.set("dataEnv", String(dataEnv));
  params.set("locale", String(locale));
  return `https://nether.wowhead.com/tooltip/${pathType}/${target.id}?${params}`;
}

function absolutizeFragment(html) {
  return html.replace(/\s(href|src)\s*=\s*("([^"]*)"|'([^']*)')/gi, (match, attr, quoted, doubleQuoted, singleQuoted) => {
    const value = doubleQuoted ?? singleQuoted ?? "";
    const quote = doubleQuoted !== undefined ? '"' : "'";
    if (!value || value.startsWith("#") || value.startsWith("data:") || value.startsWith("blob:")) {
      return match;
    }
    if (/^\s*javascript:/i.test(value)) {
      return ` ${attr}=${quote}#${quote}`;
    }
    try {
      const absolute = new URL(value, "https://www.wowhead.com/").href;
      return ` ${attr}=${quote}${absolute}${quote}`;
    } catch {
      return match;
    }
  });
}

function sanitizeTooltipHtml(html, icon) {
  let clean = String(html || "");
  clean = clean.replace(/<script[\s\S]*?<\/script>/gi, "");
  clean = clean.replace(/\s(on\w+|ping)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  clean = absolutizeFragment(clean);
  if (icon && /^[a-z0-9_-]+$/i.test(icon)) {
    const src = `https://wow.zamimg.com/images/wow/icons/large/${icon}.jpg`;
    clean = `<img class="snapshot-tip-icon" alt="" src="${src}" width="44" height="44">${clean}`;
  }
  return clean;
}

async function fetchTooltip(target, dataEnv, locale, pageUrl) {
  const url = tooltipRequestUrl(target, dataEnv, locale);
  const response = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json,text/plain,*/*",
      Referer: pageUrl,
    },
  });
  if (!response.ok) return null;
  const payload = await response.json();
  if (!payload || payload.error || !payload.tooltip) return null;
  return {
    html: sanitizeTooltipHtml(payload.tooltip, payload.icon),
    name: payload.name || "",
  };
}

async function mapPool(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return results;
}

export async function fetchTooltips(targets, { dataEnv, locale, pageUrl, onStatus }) {
  const saved = {};
  if (!targets.length) return saved;
  let finished = 0;
  await mapPool(targets, 8, async (target) => {
    try {
      const tooltip = await fetchTooltip(target, dataEnv, locale, pageUrl);
      if (tooltip) saved[target.key] = tooltip;
    } catch {
      // A missing tooltip should not fail the whole snapshot.
    } finally {
      finished += 1;
      if (finished === targets.length || finished % 25 === 0) {
        onStatus?.(`Saved ${Object.keys(saved).length} of ${targets.length} item tooltips`);
      }
    }
  });
  return saved;
}
