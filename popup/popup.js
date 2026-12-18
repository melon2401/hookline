const enabled = document.querySelector("#enabled");
const statusTitle = document.querySelector("#statusTitle");
const statusText = document.querySelector("#statusText");
const checked = document.querySelector("#checked");
const flagged = document.querySelector("#flagged");
const trustPage = document.querySelector("#trustPage");

chrome.storage.local.get({ enabled: true, trustedSites: [] }, (settings) => {
  enabled.checked = settings.enabled;
  paintStatus();
});

enabled.addEventListener("change", () => {
  chrome.storage.local.set({ enabled: enabled.checked });
  paintStatus();
});

function paintStatus() {
  statusTitle.textContent = enabled.checked ? "Protection is on" : "Protection is paused";
  statusText.textContent = enabled.checked ? "Hookline checks links as you browse." : "Link checks are paused on open pages.";
}

chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
  if (!tab?.id || !/^https?:/.test(tab.url || "")) { trustPage.disabled = true; return; }
  chrome.scripting?.executeScript?.({ target: { tabId: tab.id }, func: () => ({ total: document.querySelectorAll("a[href]").length, flagged: document.querySelectorAll("a[data-hookline-risk=medium],a[data-hookline-risk=high]").length }) }, ([result]) => {
    if (!result?.result) return;
    checked.textContent = result.result.total;
    flagged.textContent = result.result.flagged;
  });
  trustPage.addEventListener("click", () => {
    const hostname = new URL(tab.url).hostname;
    chrome.storage.local.get({ trustedSites: [] }, ({ trustedSites }) => {
      chrome.storage.local.set({ trustedSites: [...new Set([...trustedSites, hostname])] }, () => { trustPage.textContent = "Website trusted"; trustPage.disabled = true; });
    });
  });
});
