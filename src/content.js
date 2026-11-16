(function () {
  "use strict";
  if (globalThis.__hookline) return;
  globalThis.__hookline = true;
  const asset = (n) => chrome.runtime.getURL(`assets/ui/${n}`);
  const verdicts = new Map();  // "href|text" -> verdict
  const queue = new Map();
  let enabled = true, timer = 0, card = null, shadow = null, anchor = null, hoverTimer = 0, hideTimer = 0;

  const textOf = (a) => (a.textContent || "").trim().slice(0, 120);
  const keyOf = (a) => `${a.href}|${textOf(a)}`;
  const bare = (h) => h.replace(/^www\./, "");
  const skip = (a) => !/^https?:$/.test(a.protocol) || bare(a.hostname) === bare(location.hostname);
  // After an update Chrome cuts old tabs off from the extension; stay quiet instead of throwing.
  const ask = (message) => new Promise((done) => { try { chrome.runtime.sendMessage(message, (r) => { void chrome.runtime.lastError; done(r); }); } catch { done(null); } });

  /* ---- quietly look at links ---- */
  function look(root) {
    if (!enabled) return;
    if (root.matches?.("a[href]")) add(root);
    root.querySelectorAll?.("a[href]").forEach(add);
  }
  function add(a) {
    if (skip(a)) { if (a.dataset.hookline) mark(a, null); return; }
    const known = verdicts.get(keyOf(a));
    if (known) return mark(a, known);
    const k = keyOf(a);
    if (!queue.has(k)) queue.set(k, new Set());
    queue.get(k).add(a);
    if (!timer) timer = setTimeout(flush, 120);
  }
  async function flush() {
    timer = 0;
    const batch = [...queue.entries()].slice(0, 200);
    batch.forEach(([k]) => queue.delete(k));
    if (queue.size) timer = setTimeout(flush, 30);
    const links = batch.map(([, set]) => { const [a] = set; return { href: a.href, text: textOf(a) }; });
    const results = await ask({ type: "judge", links });
    if (!results) return;
    if (verdicts.size > 8000) verdicts.clear();
    batch.forEach(([k, set], i) => { verdicts.set(k, results[i]); set.forEach((a) => { if (keyOf(a) === k) mark(a, results[i]); }); });
    count();
  }
  function mark(a, v) {
    if (v && v.level !== "low" && enabled) { if (a.dataset.hookline !== v.level) a.dataset.hookline = v.level; }
    else if (a.dataset.hookline) delete a.dataset.hookline;
  }
  function count() {
    const n = (l) => new Set([...document.querySelectorAll(`a[data-hookline="${l}"]`)].map((a) => a.href)).size;
    const high = n("high");
    if (window === top) ask({ type: "count", risky: high + n("medium"), high });
  }

  /* ---- the note ---- */
  const CSS = `
    *{box-sizing:border-box;margin:0}
    .c{position:fixed;min-height:126px;width:min(304px,calc(100vw - 24px));padding:15px 16px 14px;border-radius:5px;overflow:hidden;pointer-events:auto;
      font:500 14px/1.36 HL,"Helvetica Neue",Arial,sans-serif;letter-spacing:-.012em;text-align:left;color:#2b1600;background:#ffcb1f url("${asset("yellow.webp")}") 0 0/240px;
      box-shadow:0 1px 1px rgba(30,10,0,.25),0 10px 28px rgba(30,10,0,.26);animation:in .16s ease-out}
    .c.high{color:#fff;background:#c8201c url("${asset("red.webp")}") 0 0/240px}
    @keyframes in{from{opacity:0;transform:translateY(4px)}}
    img{position:absolute;right:12px;top:11px;height:104px;width:auto;pointer-events:none}
    h2{font:600 22px/1 HL,"Helvetica Neue",Arial,sans-serif;letter-spacing:-.045em;padding-right:58px;text-wrap:balance}
    .to{margin:9px 58px 0 0;font-weight:700;overflow-wrap:anywhere}
    p{margin-top:9px} .to+p{margin-top:3px;padding-right:58px}
    .b{display:flex;align-items:center;gap:6px;margin-top:13px}
    button{font:600 13.5px/1 HL,"Helvetica Neue",Arial,sans-serif;letter-spacing:-.015em;border:0;border-radius:4px;padding:10px 13px;cursor:pointer;color:inherit;background:none}
    .back{background:#fff;color:#8c0f12} .go{text-decoration:underline;text-underline-offset:3px;text-decoration-thickness:1px}
    button:focus-visible{outline:2px solid currentColor;outline-offset:2px}
    @media (prefers-reduced-motion:reduce){.c{animation:none}}`;

  function make() {
    if (shadow) return;
    const host = document.createElement("div");
    host.style.cssText = "all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important";
    shadow = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style"); style.textContent = CSS; shadow.append(style);
    document.documentElement.append(host);
    // Loaded as bytes so a page's own font rules can't block it.
    fetch(asset("type.woff2")).then((r) => r.arrayBuffer()).then((b) => new FontFace("HL", b, { weight: "300 800" }).load()).then((f) => { document.fonts.add(f); position(); }).catch(() => {});
  }
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

  function show(v, { at = null, held = false, page = false } = {}) {
    make(); hide();
    anchor = at;
    card = el("section", `c ${v.level}`);
    const img = el("img"); img.src = asset(v.level === "high" ? "signal-red.webp" : "signal-yellow.webp"); img.alt = "";
    card.append(img, el("h2", "", v.level === "medium" ? (page ? "Look twice before you type" : "Look twice at this one") : page ? "This page looks like phishing" : "This looks like phishing"), el("div", "to", v.site));
    v.reasons.slice(0, held || page ? 2 : 1).forEach((r) => card.append(el("p", "", r)));
    if (held || page) {
      card.setAttribute("role", "alertdialog"); card.setAttribute("aria-label", "Hookline stopped a risky link");
      const row = el("div", "b"), back = el("button", "back", page ? "Leave this page" : "Don’t open it"), go = el("button", "go", page ? "Stay" : "Open anyway");
      back.onclick = () => { hide(); if (page) { if (history.length > 1) history.back(); else location.replace("about:blank"); } };
      go.onclick = async () => { const blank = at && at.target === "_blank"; hide(); await ask({ type: "allow", site: v.site }); if (!page) { if (blank) window.open(v.url, "_blank", "noopener"); else location.assign(v.url); } };
      row.append(back, go); card.append(row);
      card.addEventListener("keydown", (e) => { if (e.key === "Escape") { hide(); at?.focus(); } });
    } else { card.setAttribute("role", "status"); }
    card.dataset.held = held || page ? "1" : "";
    card.addEventListener("mouseenter", () => clearTimeout(hideTimer)); card.addEventListener("mouseleave", later);
    shadow.append(card); position();
    if (held) card.querySelector(".back").focus({ preventScroll: true });
  }
  function position() {
    if (!card) return;
    const w = card.offsetWidth, h = card.offsetHeight;
    if (!anchor) { card.style.right = "16px"; card.style.top = "16px"; return; }
    const r = [...anchor.getClientRects()].pop() || anchor.getBoundingClientRect();
    const below = r.bottom + 8 + h < innerHeight - 8;
    card.style.left = `${Math.max(12, Math.min(r.left, innerWidth - w - 12))}px`;
    card.style.top = `${below ? r.bottom + 8 : Math.max(12, r.top - h - 8)}px`;
  }
  function hide() { clearTimeout(hideTimer); clearTimeout(hoverTimer); card?.remove(); card = null; anchor = null; }
  function later() { clearTimeout(hideTimer); if (card && !card.dataset.held) hideTimer = setTimeout(hide, 160); }

  const linkAt = (e) => e.composedPath().find((n) => n instanceof HTMLAnchorElement && n.href);
  document.addEventListener("mouseover", (e) => {
    const a = linkAt(e); if (!a || !enabled) return;
    if (a === anchor) { clearTimeout(hideTimer); return; }
    clearTimeout(hoverTimer);
    if (!a.dataset.hookline || card?.dataset.held) return;          // safe links: nothing happens
    hoverTimer = setTimeout(() => { const v = verdicts.get(keyOf(a)); if (v && v.level !== "low") show(v, { at: a }); }, 220);
  }, { passive: true });
  document.addEventListener("mouseout", (e) => { const a = linkAt(e); if (a && !a.contains(e.relatedTarget)) { clearTimeout(hoverTimer); later(); } }, { passive: true });
  document.addEventListener("focusin", (e) => { const a = linkAt(e); if (a?.dataset.hookline && !card && a.matches(":focus-visible")) { const v = verdicts.get(keyOf(a)); if (v) show(v, { at: a }); } });
  document.addEventListener("focusout", later);
  addEventListener("scroll", () => { if (card && anchor) { if (card.dataset.held) position(); else hide(); } }, { passive: true, capture: true });
  addEventListener("pointerdown", (e) => { if (card && anchor && !e.composedPath().includes(shadow.host) && linkAt(e) !== anchor) hide(); }, true);

  function hold(e) {
    if (e.type === "auxclick" && e.button !== 1) return;
    const a = linkAt(e); if (!a || !enabled) return;
    const v = verdicts.get(keyOf(a));
    if (v?.level !== "high" || a.dataset.hookline !== "high") return;
    e.preventDefault(); e.stopImmediatePropagation(); show(v, { at: a, held: true });
  }
  addEventListener("click", hold, true); addEventListener("auxclick", hold, true);

  /* ---- start ---- */
  const seen = (n) => { const r = n.getBoundingClientRect(); return r.width > 40 && r.height > 10 && getComputedStyle(n).visibility !== "hidden"; };
  const CARD = /cc-number|card.?(?:num|no)|cardnumber|ccnum|\bcvv?\b/i, SEED = /(?:seed|recovery|secret|mnemonic).{0,12}phrase|(?:12|24).word/i;
  // What the page says it is and what it asks for. Never what you type.
  function summary() {
    const fields = [...document.querySelectorAll("input,textarea")].filter(seen);
    const label = (n) => [n.name, n.id, n.placeholder, n.autocomplete, n.getAttribute("aria-label")].join(" ");
    const pass = fields.find((n) => n.type === "password"), pay = fields.find((n) => CARD.test(label(n)));
    const seed = fields.find((n) => SEED.test(label(n))) || (fields.filter((n) => n.type !== "password").length >= 12 && SEED.test(document.body.innerText.slice(0, 4000)));
    const secret = seed ? "seed" : pay ? "card" : pass ? "password" : null;
    if (!secret) return null;
    const host = (u) => { try { return new URL(u, location.href).hostname; } catch { return ""; } };
    return {
      secret, title: document.title.slice(0, 200), siteName: document.querySelector('meta[property="og:site_name"]')?.content?.slice(0, 80) || "",
      heading: [...document.querySelectorAll("h1,h2")].filter(seen).slice(0, 3).map((n) => n.textContent.trim().slice(0, 80)).join(" | "),
      logos: [...document.querySelectorAll("img")].filter((n) => seen(n) && /logo/i.test(`${n.alt} ${n.className} ${n.id} ${n.src}`)).slice(0, 6).map((n) => ({ alt: n.alt.slice(0, 80), host: host(n.src) })),
      formHosts: [...document.querySelectorAll("form[action]")].map((f) => host(f.getAttribute("action"))).filter((h) => h && h !== location.hostname).slice(0, 5)
    };
  }
  let warned = "", lastAsk = "";
  async function checkPage() {
    if (window !== top || !enabled || !/^https?:$/.test(location.protocol) || warned === location.href) return;
    const facts = summary(), sign = location.href + JSON.stringify(facts);
    if (sign === lastAsk) return;
    lastAsk = sign;
    const v = await ask({ type: "page", href: location.href, facts });
    if (v && v.level !== "low" && warned !== location.href) { warned = location.href; show(v, { page: true }); }
  }
  // Many fake logins draw their form late, so look again, and once more as you are about to type a secret.
  document.addEventListener("focusin", (e) => { const t = e.composedPath()[0]; if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) checkPage(); }, true);
  function apply(on) {
    enabled = on;
    if (on) look(document); else { hide(); document.querySelectorAll("a[data-hookline]").forEach((a) => delete a.dataset.hookline); count(); }
  }
  chrome.storage.local.get({ enabled: true }, (s) => { apply(s.enabled); if (s.enabled) { checkPage(); setTimeout(checkPage, 1500); setTimeout(checkPage, 4000); } });
  chrome.storage.onChanged.addListener((c, area) => {
    if (area === "session" && c.allowed || area === "local" && c.trustedSites) { verdicts.clear(); hide(); look(document); }
    if (area === "local" && c.enabled) apply(c.enabled.newValue ?? true);
  });
  chrome.runtime.onMessage.addListener((m, _, reply) => { // the toolbar panel asks what is marked on this page
    if (m.type !== "risky" || window !== top) return;
    const seen = new Map();
    document.querySelectorAll("a[data-hookline]").forEach((a) => { const v = verdicts.get(keyOf(a)); if (v && v.level !== "low") seen.set(v.site, v); });
    reply([...seen.values()].sort((a, b) => (a.level < b.level ? -1 : 1)));
  });
  new MutationObserver((records) => {
    for (const r of records) { if (r.type === "attributes") { if (r.target.matches("a")) add(r.target); } else r.addedNodes.forEach((n) => { if (n.nodeType === 1) look(n); }); }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["href"] });
})();
