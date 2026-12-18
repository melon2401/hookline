"""Domain featurizer shared by training and (re-implemented identically in) src/model.js.

A registrable domain such as "allegrolokalnie-pm-depozyt61592.cyou" is turned into
hashed character n-grams plus a few coarse shape tokens. Hashing uses 32-bit FNV-1a,
which is easy to reproduce exactly in JavaScript.
"""
from __future__ import annotations

import math

N_FEATURES = 1 << 16
NGRAM_SIZES = (2, 3, 4, 5)


def fnv1a(text: str) -> int:
    h = 0x811C9DC5
    for byte in text.encode("utf-8"):
        h ^= byte
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def shape_tokens(domain: str) -> list[str]:
    label, _, tld = domain.rpartition(".")
    if not label:
        label, tld = domain, ""
    digits = sum(c.isdigit() for c in label)
    return [
        f"tld:{tld}",
        f"len:{min(len(label) // 4, 10)}",
        f"digits:{min(digits, 6)}",
        f"hyphens:{min(label.count('-'), 4)}",
        f"xn:{int(label.startswith('xn--') or '.xn--' in domain)}",
    ]


def tokens(domain: str) -> list[str]:
    padded = f"^{domain}$"
    out = [f"g{n}:{padded[i:i + n]}" for n in NGRAM_SIZES for i in range(len(padded) - n + 1)]
    out.extend(shape_tokens(domain))
    return out


def vector(domain: str) -> dict[int, float]:
    """Binary presence of each hashed token, L2-normalised. Returns {index: value}."""
    idx = {fnv1a(t) % N_FEATURES for t in tokens(domain.lower())}
    if not idx:
        return {}
    value = 1.0 / math.sqrt(len(idx))
    return {i: value for i in idx}
