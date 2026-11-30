# Hookline

**Project timeline.** The main build ran from September through November 2026. Model training and testing ran alongside development.

A Chrome extension that marks links that look like phishing and says nothing about the rest.

**[Try it in your browser](https://melon2401.github.io/hookline/)**

- **Nothing** on links that look fine.
- **A yellow light** on links worth a second look. Point at one to see why.
- **A red light** on links that look like phishing. Clicking one holds the link until you decide.
- **A card** if a page you open claims to be a company it isn’t and asks for a password, card or recovery phrase.

[Test it safely](https://melon2401.github.io/hookline/practice.html) with fake links that can’t open anything.

## Results

Tested on 33,417 phishing links from sites first reported after the tested model stopped learning, and 42,948 ordinary links:

| | Phishing caught | Phishing stopped | Ordinary links flagged |
|---|---:|---:|---:|
| Before (v0.3) | 36% | 3% | 0.7% |
| Address model | 83% | 61% | 0.8% |
| + this month’s name patterns (v1.1) | 87% | 68% | 0.8% |
| + public scam list (v1.2) | **89%** | **71%** | 0.8% |

The page check is not part of these numbers. Hookline still misses about 11 in 100 links, so no mark doesn't mean a link is safe. [Method and limits](docs/MODEL.md)

## Install

1. [Download Hookline](https://melon2401.github.io/hookline/get.html) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and pick the `hookline` folder.

## Privacy

Links are checked on your computer and never sent anywhere, and what you type is never read. Every three hours Hookline downloads public lists of newly reported scams.

## Code

| | |
|---|---|
| `src/features.js` | Turns a link into features. Training runs this same file. |
| `src/model.js`, `src/lists.js`, `src/score.js` | Model, compact site lists, final answer and reasons |
| `src/page.js` | The check on pages that ask for something secret |
| `src/background.js`, `src/content.js` | One shared checker, and the marks and notes on the page |
| `ml/` | Data collection and training |
| `art/` | Draws the halftone fish and paper |

`npm test` runs the tests. `npm run site` copies the extension's code and model into the website.

Data: OpenPhish community feed (non-commercial use only), PhishTank, PhishDestroy (MIT), Tranco. Typeface: Host Grotesk (OFL).
