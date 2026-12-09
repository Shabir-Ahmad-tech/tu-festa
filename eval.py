"""Measure detection quality on eval_set.tsv.

  python eval.py            offline rules + classifier only (deterministic, no network)
  python eval.py --ai       also runs with the LLM (needs GEMINI_API_KEY or GROQ_API_KEY in .env)
  python eval.py --live     lets link scanning run (needs internet; slower)

Run it after EVERY change. A change that does not move these numbers did not improve the checker.
"""
import argparse
import os
import sys
import time

ap = argparse.ArgumentParser()
ap.add_argument("--ai", action="store_true")
ap.add_argument("--live", action="store_true")
ap.add_argument("--lang", default="en")
ap.add_argument("--set", default="eval_set.tsv", help="file in data/, e.g. tricky_set.tsv")
args = ap.parse_args()
if not args.live:
    os.environ["CYBERGUARD_FETCH"] = "0"
    os.environ["CYBERGUARD_RDAP"] = "0"
if not args.ai:
    os.environ["CYBERGUARD_LLM"] = "none"
import engine, llm  # noqa: E402

rows = []
for line in open(os.path.join(os.path.dirname(__file__), "data", args.set), encoding="utf-8"):
    if line.strip() and not line.startswith("#"):
        label, kind, cat, text = line.rstrip("\n").split("\t", 3)
        rows.append((int(label), kind, cat, text))
if args.ai and not llm.enabled():
    sys.exit("No API key found. Put GEMINI_API_KEY or GROQ_API_KEY in .env (see .env.example).")

pause = 60.0 / int(os.environ.get("CYBERGUARD_LLM_RPM", "10")) + 0.2 if args.ai else 0
results = []
for label, kind, cat, text in rows:
    out = engine.process("checks/url" if kind == "url" else "checks/message", {"text": text, "language": args.lang, "online": args.ai or args.live})
    results.append((label, kind, cat, text, out["level"], out["analysis"]["mode"]))
    if args.ai:
        time.sleep(pause)


def report(name, flagged):
    tp = sum(1 for r in results if r[0] and flagged(r[4]))
    fn = sum(1 for r in results if r[0] and not flagged(r[4]))
    fp = sum(1 for r in results if not r[0] and flagged(r[4]))
    tn = sum(1 for r in results if not r[0] and not flagged(r[4]))
    prec = tp / (tp + fp) if tp + fp else 0
    rec = tp / (tp + fn) if tp + fn else 0
    f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0
    print("%-34s precision %.2f  recall %.2f  F1 %.2f | false-alarm rate %.2f  miss rate %.2f   (TP %d FN %d FP %d TN %d)" % (
        name, prec, rec, f1, fp / (fp + tn) if fp + tn else 0, fn / (fn + tp) if fn + tp else 0, tp, fn, fp, tn))


mode = "AI + rules" if args.ai else "rules only (offline)"
used_ai = sum(1 for r in results if r[5] == "ai")
print("\nCYBERGUARD eval · %d items · mode: %s · AI actually used on %d" % (len(results), mode, used_ai))
report("flag at 'suspicious' or higher", lambda l: l in ("suspicious", "high"))
report("flag at 'caution' or higher", lambda l: l != "low")
print("\nBy category (scams: caught at >= suspicious; legit: wrongly flagged at >= caution):")
for cat, lab in dict.fromkeys((r[2], r[0]) for r in results):
    rs = [r for r in results if r[2] == cat and r[0] == lab]
    if lab:
        print("  %-14s scam  caught %d/%d" % (cat, sum(r[4] in ("suspicious", "high") for r in rs), len(rs)))
    else:
        print("  %-14s legit wrongly flagged %d/%d" % (cat, sum(r[4] != "low" for r in rs), len(rs)))
print("\nMistakes:")
for label, kind, cat, text, level, _ in results:
    if (label and level not in ("suspicious", "high")) or (not label and level != "low"):
        print("  [%s -> %-10s] (%s) %s" % ("SCAM " if label else "legit", level, cat, text[:90]))
