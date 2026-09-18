# Hookline

A Chrome extension that marks links that look like phishing and says nothing about the rest.

**[Try it in your browser](https://melon2401.github.io/hookline/)**

- **Nothing** on links that look fine.
- **A lemon** on links worth a second look. Point at it to see why.
- **A tomato** on links that look like phishing. Clicking one holds the link until you decide.

## Results

Tested on 33,417 phishing links from sites first reported after the tested model stopped learning, and 42,948 ordinary links:

| | Phishing caught | Phishing stopped | Ordinary links flagged |
|---|---:|---:|---:|
| Before (v0.3) | 36% | 3% | 0.7% |
| Now (v1.0) | **83%** | **61%** | 0.8% |

It still misses about 17 in 100, so no mark doesn't mean a link is safe. [Method and limits](docs/MODEL.md)

## Install

1. Download this repository and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and pick the folder.

## Privacy

Links are checked on your computer and never sent anywhere. Twice a day Hookline downloads a public list of newly reported phishing links.

## Code

| | |
|---|---|
| `src/features.js` | Turns a link into features. Training runs this same file. |
| `src/model.js`, `src/lists.js`, `src/score.js` | Model, compact site lists, final answer and reasons |
| `src/background.js`, `src/content.js` | One shared checker, and the marks and notes on the page |
| `ml/` | Data collection and training |
| `art/` | Draws the halftone fruit and paper |

`npm test` runs the tests. `npm run site` copies the extension's code and model into the website.

Data: OpenPhish community feed (non-commercial use only), PhishTank, Tranco. Typeface: Host Grotesk (OFL).
