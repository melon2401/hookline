const $ = (id) => document.getElementById(id);
const FRUIT = { low: "lime", medium: "lemon", high: "tomato", off: "lime" };
const ask = (links) => chrome.runtime.sendMessage({ type: "judge", links });
let page = null, worst = "low";

function paint(level, title) {
  document.body.dataset.level = level;
  document.querySelector(".fruit").src = `../assets/ui/${FRUIT[level]}.webp`;
  $("title").textContent = title;
}
function row(v) { const li = document.createElement("li"), b = document.createElement("b"); b.textContent = v.site; li.append(b, v.reasons[0] || ""); return li; }

async function start() {
  const { enabled = true } = await chrome.storage.local.get("enabled");
  $("enabled").checked = enabled;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url || !/^https?:/.test(tab.url)) return paint(enabled ? "low" : "off", enabled ? "Nothing to check here" : "Hookline is off");
  $("site").textContent = new URL(tab.url).hostname.replace(/^www\./, "");
  if (!enabled) return paint("off", "Hookline is off");
  [page] = await ask([{ href: tab.url, text: "" }]);
  let links = [];
  try { links = await chrome.tabs.sendMessage(tab.id, { type: "risky" }) || []; } catch { /* page opened before Hookline was added */ }
  if (page.level !== "low") { worst = page.level; $("list").append(row(page)); $("trust").hidden = false; return paint(worst, worst === "high" ? "This page looks like phishing" : "Look twice at this page"); }
  if (!links.length) return paint("low", "Nothing risky here");
  worst = links.some((l) => l.level === "high") ? "high" : "medium";
  links.slice(0, 3).forEach((l) => $("list").append(row(l)));
  paint(worst, links.length === 1 ? "1 link to watch out for" : `${links.length} links to watch out for`);
}
$("enabled").addEventListener("change", async (e) => { await chrome.storage.local.set({ enabled: e.target.checked }); location.reload(); });
$("trust").addEventListener("click", async () => {
  const { trustedSites = [] } = await chrome.storage.local.get("trustedSites");
  await chrome.storage.local.set({ trustedSites: [...new Set([...trustedSites, page.site])] }); location.reload();
});
$("form").addEventListener("submit", (e) => { e.preventDefault(); check(); });
$("link").addEventListener("input", () => check());
async function check() {
  let t = $("link").value.trim().replace(/^hxxp/i, "http").replace(/\[\.\]/g, ".");
  $("answer").replaceChildren();
  if (!/^[^\s]+\.[^\s]{2,}/.test(t)) return;
  if (!/^https?:\/\//i.test(t)) t = `https://${t}`;
  const [v] = await ask([{ href: t, text: "" }]);
  const b = document.createElement("b"); b.textContent = v.site;
  $("answer").replaceChildren(b, v.level === "low" ? ": nothing suspicious in the address." : v.level === "high" ? ` looks like phishing. ${v.reasons[0]}` : ` needs a second look. ${v.reasons[0]}`);
}
start();
