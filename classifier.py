"""Supervised document-frequency text classifier trained on bilingual examples."""
import math
import re
import unicodedata
from collections import Counter
from pathlib import Path


def features(message):
    tokens = re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", message).casefold())
    result = set(tokens)
    for token in tokens:
        if re.search(r"[가-힣]", token):
            result.update(token[i:i + 2] for i in range(len(token) - 1))
    result.update(a + " " + b for a, b in zip(tokens, tokens[1:]))
    return result


def train():
    counts = [Counter(), Counter()]
    sizes = [0, 0]
    for row in (Path(__file__).resolve().parent / "data" / "training.tsv").read_text(encoding="utf-8").splitlines():
        label, message = row.split("\t", 1)
        group = int(label)
        counts[group].update(features(message))
        sizes[group] += 1
    weights = {}
    for term in counts[0].keys() | counts[1].keys():
        if counts[0][term] + counts[1][term] >= 2:
            # Smoothed document frequencies. Equal class priors avoid a base-rate claim.
            weights[term] = math.log(((counts[1][term] + 1) / (sizes[1] + 2)) /
                                     ((counts[0][term] + 1) / (sizes[0] + 2)))
    return weights


WEIGHTS = train()


def classify(message):
    terms = sorted((t for t in features(message) if t in WEIGHTS), key=lambda t: (-abs(WEIGHTS[t]), t))
    score = sum(WEIGHTS[t] for t in terms) / math.sqrt(max(1, len(terms)))
    return {"signal": "review" if len(terms) >= 2 and score >= 1.25 else "inconclusive",
            "model": "bilingual-document-frequency-v1", "matched_features": len(terms),
            "review_terms": [t for t in terms if WEIGHTS[t] > 0][:4]}
