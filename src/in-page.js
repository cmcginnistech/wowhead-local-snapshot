export async function loadTooltipsInPage({ targets, dataEnv, locale }) {
  const typePath = {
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

  function absolutize(html) {
    return html.replace(/\s(href|src)\s*=\s*("([^"]*)"|'([^']*)')/gi, (match, attr, quoted, doubleQuoted, singleQuoted) => {
      const value = doubleQuoted ?? singleQuoted ?? "";
      const quote = doubleQuoted !== undefined ? '"' : "'";
      if (!value || value.startsWith("#") || value.startsWith("data:") || value.startsWith("blob:")) return match;
      if (/^\s*javascript:/i.test(value)) return ` ${attr}=${quote}#${quote}`;
      try {
        return ` ${attr}=${quote}${new URL(value, "https://www.wowhead.com/").href}${quote}`;
      } catch {
        return match;
      }
    });
  }

  function sanitize(html, icon) {
    let clean = String(html || "");
    clean = clean.replace(/<script[\s\S]*?<\/script>/gi, "");
    clean = clean.replace(/\s(on\w+|ping)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    clean = absolutize(clean);
    if (icon && /^[a-z0-9_-]+$/i.test(icon)) {
      const src = `https://wow.zamimg.com/images/wow/icons/large/${icon}.jpg`;
      clean = `<img class="snapshot-tip-icon" alt="" src="${src}" width="44" height="44">${clean}`;
    }
    return clean;
  }

  const saved = {};
  let cursor = 0;
  async function run() {
    while (cursor < targets.length) {
      const target = targets[cursor];
      cursor += 1;
      try {
        const pathType = typePath[target.type] || target.type;
        const params = new URLSearchParams(target.extraQuery || "");
        params.set("dataEnv", String(dataEnv));
        params.set("locale", String(locale));
        const response = await fetch(`https://nether.wowhead.com/tooltip/${pathType}/${target.id}?${params}`, {
          headers: { Accept: "application/json,text/plain,*/*" },
        });
        if (!response.ok) continue;
        const payload = await response.json();
        if (!payload || payload.error || !payload.tooltip) continue;
        saved[target.key] = { html: sanitize(payload.tooltip, payload.icon), name: payload.name || "" };
      } catch {
        // A missing tooltip should not fail the snapshot.
      }
    }
  }
  const workers = Math.min(6, targets.length);
  if (workers > 0) await Promise.all(Array.from({ length: workers }, () => run()));
  return saved;
}

export function installSnapshot({ tooltips, css, runtime }) {
  const style = document.createElement("style");
  style.id = "snapshot-local-css";
  style.textContent = css;
  document.head.appendChild(style);

  const count = Object.keys(tooltips).length;
  const slot = document.querySelector(".snapshot-tip-count");
  if (slot) {
    slot.setAttribute("data-count", String(count));
    slot.textContent = count === 1 ? "1 item tooltip saved in this file." : `${count} item tooltips saved in this file.`;
  }

  const data = document.createElement("script");
  data.id = "snapshot-tooltips";
  data.type = "application/json";
  data.textContent = JSON.stringify(tooltips).replace(/</g, "\\u003c");
  document.body.appendChild(data);

  const script = document.createElement("script");
  script.textContent = runtime;
  document.body.appendChild(script);
}
