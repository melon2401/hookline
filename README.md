# Hookline

Hookline is a local-first Chrome extension that adds quiet, inline warnings to links that deserve a second look.

**[Try it in your browser →](https://melon2401.github.io/hookline/)** Paste any link and see its risk score, the part of the address that really matters, and why. The model runs entirely on the page.

## Install locally

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select this `hookline` folder.
4. For the local demo, open Hookline's extension details and enable **Allow access to file URLs**.
5. Open `demo/index.html`.

The demo uses only reserved `.test` and TEST-NET documentation destinations. It does not require or link to a live phishing website. Hover the fixtures to inspect Hookline's cards; do not choose **Open anyway**.

## Results

On phishing domains first reported **after** the model was trained (Oct–Dec 2026), the
trained domain classifier lifts Hookline from catching **4%** of new phishing domains to
**55%**, with **34%** marked high-risk at a **0.13%** high-risk false-positive rate.
Method, leakage controls and limits: [docs/MODEL-2026-12-18.md](docs/MODEL-2026-12-18.md).

## How it works

```text
link on page ─► URL rules (HTTPS, IPs, @, punycode, shorteners, TLDs, keywords)
              ├► reputation Bloom filter (exact known phishing URLs, 512 KiB)
              └► trained domain model (char n-grams → logistic regression, 350 KB)
                         │
                         ▼
             low / medium / high  ─► inline card, high-risk clicks held
```

Everything runs in the browser. No URL is sent anywhere.

## Current behavior

- Scores HTTP(S) links locally; no browsing data leaves the browser.
- Checks exact destinations against a compact, locally bundled filter built from verified PhishTank URLs.
- Leaves ordinary low-risk links visually untouched, but shows a green assessment card when the user hovers or focuses them.
- Underlines medium/high-risk links and shows a compact, color-coded Hookline card on hover or keyboard focus.
- Prevents high-risk navigation until the user chooses **Open anyway**.
- Stores the on/off toggle and trusted websites in `chrome.storage.local`.

The scorer is intentionally heuristic and must not be presented as a guarantee that a link is safe or malicious.

The bundled reputation snapshot catches threats known when the snapshot was built. It requires regular rebuilding to remain current and does not replace evaluation against later, unseen phishing data.

## Test

```sh
npm test          # scorer, model parity with Python, public-suffix handling
npm run compare   # rules vs rules + model on the held-out test split
```

## Retrain the model

See [docs/MODEL-2026-12-18.md](docs/MODEL-2026-12-18.md#reproduce). Training uses
`ml/train.py`; the extension's JavaScript port lives in `src/model.js`.

## Safe dataset benchmark

The benchmark scores URL strings from a verified phishing feed and a benign-domain list without visiting any destination:

```sh
npm run benchmark -- --phishing .benchmark/data/online-valid.csv --benign .benchmark/data/top-1m.csv --limit 5000
```

Add `--reputation assets/reputation.json` to evaluate the bundled known-threat layer. Do not describe that same-snapshot result as novel-threat accuracy.

Never open URLs from the phishing dataset in a browser. The `.benchmark/data` directory is intentionally ignored by Git.
