(function () {
  "use strict";
  if (!globalThis.HooklineScorer || globalThis.__hooklineLoaded) return;
  globalThis.__hooklineLoaded = true;

  const state = { enabled: true, trusted: [], activeLink: null, activeResult: null, hideTimer: null };
  const host = document.createElement("div");
  host.id = "hookline-root";
  host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none";
  const shadow = host.attachShadow({ mode: "closed" });
  document.documentElement.appendChild(host);

  const style = document.createElement("style");
  style.textContent = `
    @font-face{font-family:Montserrat;src:url('${chrome.runtime.getURL("assets/montserrat.ttf")}') format('truetype');font-style:normal;font-weight:100 900;font-display:swap}
    *{box-sizing:border-box}.hl-card{--wash:#f9d9a0;--ink:#6e2f0f;--accent:#ffc44d;position:fixed;width:min(370px,calc(100vw - 24px));padding:18px;border:1.5px solid var(--ink);border-radius:12px;background:var(--wash);color:var(--ink);font-family:Montserrat,Arial,sans-serif;box-shadow:0 14px 38px rgba(28,18,12,.18);pointer-events:auto;opacity:0;transform:translateY(5px) scale(.99);transition:opacity .13s ease,transform .13s ease}
    .hl-card[data-level=low]{--wash:#ddefdd;--ink:#173f31;--accent:#82dfb2}.hl-card[data-level=medium]{--wash:#ffe1a1;--ink:#6e2f0f;--accent:#ffc44d}.hl-card[data-level=high]{--wash:#f2c5c7;--ink:#641e2b;--accent:#ff8294}.hl-card[data-open=true]{opacity:1;transform:none}.hl-brand{display:flex;align-items:center;gap:9px;margin-bottom:12px;font-size:13px;font-weight:700;letter-spacing:.01em}.hl-brand svg{width:27px;height:27px;flex:none}.hl-title{margin:0 0 13px;font-size:20px;line-height:1.25;font-weight:750;letter-spacing:-.025em}.hl-rule{height:1px;background:var(--ink);opacity:.35;margin-bottom:13px}.hl-reasons{margin:0;padding-left:20px;display:grid;gap:8px;font-size:13px;font-weight:500;line-height:1.42}.hl-actions{display:flex;align-items:center;gap:10px;margin-top:17px}.hl-btn{appearance:none;border:0;font:650 13px/1 Montserrat,Arial,sans-serif;cursor:pointer}.hl-back{min-width:132px;padding:13px 18px;border-radius:7px;background:#111;color:var(--accent)}.hl-open{padding:13px 10px;background:transparent;color:var(--ink)}.hl-btn:focus-visible{outline:3px solid var(--accent);outline-offset:3px}.hl-marked{ text-decoration-line:underline!important;text-decoration-style:solid!important;text-decoration-color:var(--hl-color)!important;text-decoration-thickness:2px!important;text-underline-offset:3px!important}.hl-dot{display:inline-block;width:7px;height:7px;margin-left:4px;border:1px solid currentColor;border-radius:50%;background:var(--hl-color);vertical-align:super}
    .hl-card{width:min(440px,calc(100vw - 24px));padding:12px 16px;border-radius:8px;visibility:hidden;max-height:calc(100vh - 24px);overflow:auto}
    .hl-card[data-open=true]{visibility:visible}
    .hl-card[data-level=low]{--wash:#bfe5cc}
    .hl-card[data-level=medium]{--wash:#ffd17a}
    .hl-card[data-level=high]{--wash:#eda4ae}
    .hl-brand{margin-bottom:6px}.hl-brand img{width:22px;height:22px}
    .hl-title{font-size:17px;margin-bottom:8px}.hl-rule{margin-bottom:8px}
    .hl-reasons{gap:3px}.hl-actions{margin-top:10px}
    .hl-back,.hl-open{padding-block:9px}
    @media(prefers-reduced-motion:reduce){.hl-card{transition:none}}
  `;
  shadow.appendChild(style);

  const logo = `<img src="${chrome.runtime.getURL("assets/logo.svg")}" alt="">`;
  const card = document.createElement("aside");
  card.className = "hl-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Hookline link warning");
  shadow.appendChild(card);

  function domainIsTrusted(url) {
    try { return state.trusted.includes(new URL(url).hostname); } catch { return false; }
  }


  function positionCard(link) {
    const r = link.getBoundingClientRect();
    const width = card.offsetWidth;
    let left = r.right + 12;
    if (left + width > innerWidth - 12) left = Math.max(12, r.left - width - 12);
    let top = r.top - 18;
    const estimate = card.offsetHeight;
    if (top + estimate > innerHeight - 12) top = Math.max(12, innerHeight - estimate - 12);
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
  }

  function renderCard(link, result) {
    clearTimeout(state.hideTimer);
    state.activeLink = link;
    state.activeResult = result;
    card.dataset.level = result.level;
    card.innerHTML = `<div class="hl-brand">${logo}<span>Hookline</span></div><h2 class="hl-title">${result.title}</h2><div class="hl-rule"></div><ul class="hl-reasons">${result.reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul><div class="hl-actions"><button class="hl-btn hl-back" type="button">Go back</button><button class="hl-btn hl-open" type="button">Open anyway</button></div>`;
    positionCard(link);
    card.dataset.open = "true";
    card.querySelector(".hl-back").addEventListener("click", hideCard);
    card.querySelector(".hl-open").addEventListener("click", () => {
      const href = result.url;
      hideCard();
      if (location.protocol === "file:" && link.hasAttribute("data-hookline-demo")) return;
      if (/^https?:\/\//i.test(href)) location.assign(href);
    });
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
  }

  function hideCard() {
    card.dataset.open = "false";
    state.activeLink = null;
    state.activeResult = null;
  }

  function scheduleHide() {
    clearTimeout(state.hideTimer);
    state.hideTimer = setTimeout(() => {
      if (!card.matches(":hover") && !state.activeLink?.matches(":hover,:focus")) hideCard();
    }, 180);
  }

  const markers = new WeakMap();

  function assess(link) {
    const href = link.href;
    if (!state.enabled || !/^https?:\/\//i.test(href) || domainIsTrusted(href)) return null;
    return HooklineScorer.scoreUrl(href, location.href);
  }

  function decorate(link) {
    const result = assess(link);
    if (result) link.dataset.hooklineRisk = result.level;
    else delete link.dataset.hooklineRisk;
    if (!markers.has(link)) {
      markers.set(link, document.createElement("span"));
      watchLink(link);
    }
    const dot = markers.get(link);
    if (result && result.level !== "low") {
      dot.className = "hookline-risk-dot";
      dot.setAttribute("aria-hidden", "true");
      if (dot.parentNode !== link) link.appendChild(dot);
    } else {
      dot.remove();
    }
    if (state.activeLink === link && state.activeResult?.url !== result?.url) hideCard();
  }

  function watchLink(link) {
    function inspect() {
      const current = assess(link);
      if (current) renderCard(link, current);
    }
    link.addEventListener("mouseenter", inspect);
    link.addEventListener("focus", inspect);
    link.addEventListener("mouseleave", scheduleHide);
    link.addEventListener("blur", scheduleHide);
    function warn(event) {
      const current = assess(link);
      if (current?.level !== "high") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      renderCard(link, current);
      card.querySelector(".hl-back").focus();
    }
    link.addEventListener("click", warn, true);
    link.addEventListener("auxclick", (event) => {
      if (event.button === 1) warn(event);
    }, true);
  }

  function scan(root = document) {
    if (!state.enabled) return;
    if (root.matches?.("a[href]")) decorate(root);
    root.querySelectorAll?.("a[href]").forEach(decorate);
  }

  function applySettings(settings) {
    state.enabled = settings.enabled;
    state.trusted = settings.trustedSites;
    clearTimeout(state.hideTimer);
    hideCard();
    document.querySelectorAll("a[href], a[data-hookline-risk]").forEach(decorate);
  }

  card.addEventListener("mouseleave", scheduleHide);
  card.addEventListener("mouseenter", () => clearTimeout(state.hideTimer));

  function loadSettings() {
    const loadJson = (file) => fetch(chrome.runtime.getURL(file)).then((response) => response.ok ? response.json() : null).catch(() => null);
    const loadFeed = Promise.all([
      loadJson("assets/reputation.json").then((data) => data && HooklineScorer.loadReputation(data)),
      loadJson("assets/domain-model.json").then((data) => data && globalThis.HooklineModel && HooklineModel.loadModel(data)),
      loadJson("assets/public-suffixes.json").then((data) => data && globalThis.HooklineModel && HooklineModel.loadSuffixes(data))
    ]).catch(() => false);
    loadFeed.finally(() => {
      chrome.storage.local.get({ enabled: true, trustedSites: [] }, (settings) => {
        applySettings(settings);
        chrome.storage.onChanged.addListener((changes, area) => {
          if (area !== "local" || (!changes.enabled && !changes.trustedSites)) return;
          applySettings({
            enabled: changes.enabled ? changes.enabled.newValue ?? true : state.enabled,
            trustedSites: changes.trustedSites ? changes.trustedSites.newValue ?? [] : state.trusted
          });
        });
      });
    });
  }

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes" && record.target.matches("a")) decorate(record.target);
      for (const node of record.addedNodes) if (node.nodeType === Node.ELEMENT_NODE) scan(node);
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["href"] });
  loadSettings();
})();
