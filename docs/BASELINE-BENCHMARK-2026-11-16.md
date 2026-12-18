# Hookline baseline benchmark — November 16, 2026

## Method

Hookline scored URL strings offline. It did not request, render, or visit any destination.

- Positive set: 5,000 verified, online phishing URLs from the PhishTank downloadable database.
- Negative set: the first 5,000 domains in the current Tranco top-sites list.
- A medium- or high-risk verdict counted as a phishing detection.
- A medium- or high-risk verdict on the benign set counted as a false positive.

## Results

| Metric | Result |
|---|---:|
| Phishing recall | 16.30% |
| High-risk phishing recall | 0.40% |
| False-positive rate | 0.18% |
| Benign specificity | 99.82% |

Phishing verdicts: 4,185 low, 795 medium, and 20 high.

Benign verdicts: 4,991 low, 9 medium, and 0 high.

## Interpretation

The rule-only scorer is conservative. It rarely flags popular benign domains, but it misses too many phishing URLs to provide strong standalone protection. URL-shape heuristics cannot reliably identify clean-looking compromised sites or reputable redirect services used in attacks.

Hookline should remain labeled as an early prototype until it adds a time-aware reputation layer and is evaluated against a later, unseen phishing snapshot. A blocklist must not be evaluated on the same snapshot used to build it.

## Version 0.2 known-threat reputation result

Hookline 0.2 adds a 512 KiB local Bloom filter containing normalized full URLs from the current verified PhishTank snapshot. It stores hashes rather than readable phishing URLs and performs lookups locally.

On the same 5,000 phishing samples used to build the filter:

| Metric | Result |
|---|---:|
| Known-feed phishing recall | 100.00% |
| Known-feed high-risk recall | 100.00% |
| Total benign warning rate | 0.20% |
| Benign specificity | 99.80% |

This measures known-threat coverage, not generalization. It must not be reported as 100% accuracy. The legitimate comparison set also contains one URL, `https://kakaku.com/`, that appears verbatim in the verified PhishTank feed; this is a dataset-label conflict rather than a Bloom-filter collision.

The proper next test is temporal: build the reputation filter from snapshot A, then evaluate it and the heuristics on a later snapshot B without rebuilding first.

## Reproduce

```sh
npm run benchmark -- --phishing .benchmark/data/online-valid.csv --benign .benchmark/data/top-1m.csv --limit 5000
```

The datasets are intentionally excluded from Git. Never open phishing-dataset URLs in a browser.

## Sources

- PhishTank developer database documentation: https://www.phishtank.org/developer_info.php
- Tranco ranking and methodology: https://tranco-list.eu/
