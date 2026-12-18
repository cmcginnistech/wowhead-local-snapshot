export const LOCAL_CSS = `
.snapshot-banner {
  position: sticky;
  top: 0;
  z-index: 200000;
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  align-items: baseline;
  padding: 10px 18px;
  background: #1b1408;
  color: #f0e2c0;
  border-bottom: 1px solid #6d5420;
  font: 13px/1.45 Arial, "Helvetica Neue", Helvetica, sans-serif;
}
.snapshot-banner a { color: #ffd35a; }
.snapshot-banner strong { color: #ffe7a3; font-weight: 700; }
.snapshot-video-link {
  margin: 12px 0;
  padding: 10px 12px;
  background: #221c12;
  border: 1px solid #6d5420;
}
body.snapshot-local .sidebar-wrapper,
body.snapshot-local .skin-wrapper,
body.snapshot-local .htlad,
body.snapshot-local .tude-ads,
body.snapshot-local .htl-ad,
body.snapshot-local .injected-ad-container,
body.snapshot-local .injected-container,
body.snapshot-local .zaf-block,
body.snapshot-local #onetrust-consent-sdk,
body.snapshot-local #newsletter-cta-wrapper,
body.snapshot-local .wh-twitch,
body.snapshot-local iframe,
body.snapshot-local [id^="google_ads"],
body.snapshot-local [id^="adl-"],
body.snapshot-local #premium-house-block,
body.snapshot-local .house-cta-container {
  display: none !important;
}
body.snapshot-local .layout-wrapper {
  overflow: visible !important;
}
body.snapshot-local #page-content,
body.snapshot-local #main,
body.snapshot-local .main-contents,
body.snapshot-local .guide-content {
  min-width: 0 !important;
}
@media (max-width: 1100px) {
  body.snapshot-local #page-content,
  body.snapshot-local #main,
  body.snapshot-local .main-contents,
  body.snapshot-local .guide-content,
  body.snapshot-local .interior-sidebar-parent {
    width: 100% !important;
    max-width: 100% !important;
  }
}
.snapshot-tooltip {
  position: fixed;
  z-index: 200001;
  width: max-content;
  max-width: min(360px, calc(100vw - 24px));
  padding: 8px 10px;
  background: #111;
  color: #fff;
  border: 1px solid #5c5c5c;
  border-radius: 4px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55);
  pointer-events: none;
  font: 12px/1.35 "Open Sans", Arial, Helvetica, sans-serif;
}
.snapshot-tooltip:not([hidden]) {
  display: block !important;
  visibility: visible !important;
}
.snapshot-tooltip img.snapshot-tip-icon {
  float: left;
  width: 44px;
  height: 44px;
  margin: 0 8px 4px 0;
  border-radius: 4px;
  background: #000;
}
.snapshot-tooltip table { width: 100%; border-collapse: collapse; }
.snapshot-tooltip td, .snapshot-tooltip th {
  vertical-align: top;
  font-weight: normal;
  white-space: normal;
  word-break: break-word;
}
.snapshot-tooltip a { color: inherit; text-decoration: none; }
.snapshot-tooltip .q0 { color: #9d9d9d; }
.snapshot-tooltip .q1 { color: #ffffff; }
.snapshot-tooltip .q2 { color: #1eff00; }
.snapshot-tooltip .q3 { color: #0070dd; }
.snapshot-tooltip .q4 { color: #a335ee; }
.snapshot-tooltip .q5 { color: #ff8000; }
.snapshot-tooltip .q6 { color: #e6cc80; }
`.trim();

export const RUNTIME_SCRIPT = `
(function () {
  var tooltipRoot = document.getElementById("snapshot-tooltips");
  var tooltips = {};
  if (tooltipRoot) {
    try { tooltips = JSON.parse(tooltipRoot.textContent || "{}"); } catch (error) { tooltips = {}; }
  }

  var tip = document.createElement("div");
  tip.className = "snapshot-tooltip";
  tip.hidden = true;
  tip.setAttribute("role", "tooltip");
  document.body.appendChild(tip);
  var current = null;

  function move(event) {
    var pad = 12;
    var rect = tip.getBoundingClientRect();
    var x = event.clientX + 18;
    var y = event.clientY + 20;
    if (x + rect.width > window.innerWidth - pad) x = event.clientX - rect.width - 16;
    if (y + rect.height > window.innerHeight - pad) y = event.clientY - rect.height - 16;
    tip.style.left = Math.max(pad, x) + "px";
    tip.style.top = Math.max(pad, y) + "px";
  }

  function hide() {
    current = null;
    tip.hidden = true;
    tip.innerHTML = "";
  }

  document.addEventListener("mouseover", function (event) {
    var anchor = event.target.closest ? event.target.closest("[data-snapshot-tip]") : null;
    if (!anchor) return;
    if (current === anchor) return;
    var entry = tooltips[anchor.getAttribute("data-snapshot-tip")];
    if (!entry || !entry.html) return;
    current = anchor;
    tip.innerHTML = entry.html;
    tip.hidden = false;
    move(event);
  });

  document.addEventListener("mouseout", function (event) {
    var anchor = event.target.closest ? event.target.closest("[data-snapshot-tip]") : null;
    if (!anchor || anchor !== current) return;
    var next = event.relatedTarget;
    if (next && anchor.contains(next)) return;
    hide();
  });

  document.addEventListener("mousemove", function (event) {
    if (!tip.hidden) move(event);
  });

  document.addEventListener("scroll", function () {
    if (!tip.hidden) hide();
  }, true);

  function activateTabs(buttons, panels, index) {
    buttons.forEach(function (button, buttonIndex) {
      var on = buttonIndex === index;
      button.setAttribute("aria-selected", on ? "true" : "false");
      if (on) button.setAttribute("data-selected", "true");
      else button.removeAttribute("data-selected");
      button.tabIndex = on ? 0 : -1;
    });
    panels.forEach(function (panel, panelIndex) {
      panel.style.display = panelIndex === index ? "block" : "none";
    });
  }

  document.querySelectorAll(".tabs-wrapper").forEach(function (wrapper) {
    var buttons = Array.prototype.slice.call(
      wrapper.querySelectorAll(":scope > .tabs-mount .tabs > button, :scope > .tabs-mount .tabs > a")
    );
    var contents = wrapper.querySelector(":scope > .tabbed-contents");
    if (!contents) return;
    var panels = Array.prototype.slice.call(contents.children);
    if (!buttons.length) {
      var anyShown = panels.some(function (panel) { return panel.style.display !== "none"; });
      if (!anyShown) {
        panels.forEach(function (panel) { panel.style.display = "block"; });
      }
      return;
    }
    buttons.forEach(function (button, index) {
      button.addEventListener("click", function (event) {
        event.preventDefault();
        activateTabs(buttons, panels, index);
      });
    });
  });

  var gearPanels = {
    gear: ".gear-planner-slots-wrapper",
    talents: ".gear-planner-talents",
    legacy: ".gear-planner-legacy",
    stats: ".gear-planner-stat-summary"
  };

  document.querySelectorAll("section.gear-planner").forEach(function (section) {
    var nav = section.querySelector(":scope > .gear-planner-tabbed-nav, :scope > .wh-tabs");
    var content = section.querySelector(":scope > .gear-planner-content");
    if (!nav || !content) return;
    var buttons = Array.prototype.slice.call(nav.querySelectorAll("button"));
    function nameOf(button) {
      return (button.getAttribute("aria-label") || button.textContent || "").trim().toLowerCase();
    }
    function show(name) {
      section.setAttribute("data-tab", name);
      Object.keys(gearPanels).forEach(function (key) {
        var panel = content.querySelector(":scope > " + gearPanels[key]);
        if (panel) panel.style.display = key === name ? "block" : "none";
      });
      var custom = content.querySelector(":scope > .gear-planner-customization");
      if (custom) custom.style.display = "none";
      buttons.forEach(function (button) {
        var on = nameOf(button) === name;
        button.setAttribute("aria-selected", on ? "true" : "false");
        if (on) button.setAttribute("data-active", "true");
        else button.removeAttribute("data-active");
      });
    }
    buttons.forEach(function (button) {
      button.addEventListener("click", function (event) {
        event.preventDefault();
        var name = nameOf(button);
        if (gearPanels[name]) show(name);
      });
    });
  });
})();
`.trim();
