#!/usr/bin/env python3
"""Score every judge against the owner's draft votes: Spearman, pairwise accuracy and AUC per split.

Usage:
  score.py --labels calibration/owner-drafts.jsonl --cache <dir> [--draft-judge <dir> ...] [--owner-ledes <dir>]
           [--old-csv <votes.csv>] [--json <run.json>]

<cache>/lint/<id>.json and <cache>/jev/<id>.json are the outputs of `inkling check --lint-only --json` and
`inkling judge --json` on each draft (tools/owner-draft/run.sh writes them). A --draft-judge dir holds the
<id>.verdict.json files of `inkling drafts calibrate`; pass it more than once to average reruns.
--owner-ledes is a `inkling titles prompts` dir run on the first paragraph of each draft, one line per draft
in labels order. --old-csv carries judge_claude and judge_gpt columns per node_id from an earlier judge.
Higher scores mean the judge likes the draft more; the lint and Jev scores are minus their findings.
See docs/tools/owner-draft.md.
"""
import argparse, csv, json, math, os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from metrics import agreement  # noqa: E402


def load_jsonl(p):
    return [json.loads(l) for l in open(p) if l.strip()]


def words(t):
    return max(1, len(re.findall(r"\w+", t)))


def verdict(path):
    t = open(path).read()
    m = re.search(r"\{[\s\S]*\}", t)
    return json.loads(m.group(0)) if m else None


def judges_for(items, a):
    # Not a judge: how much text there is. Any judge should beat it.
    scores = {"length (log characters), reference": {d["id"]: math.log(len(d["text"]) or 1) for d in items}}
    if a.cache:
        lint, jev, jevp = {}, {}, {}
        for d in items:
            lp = os.path.join(a.cache, "lint", d["id"] + ".json")
            jp = os.path.join(a.cache, "jev", d["id"] + ".json")
            w = words(d["text"]) / 100
            if os.path.exists(lp):
                f = json.load(open(lp))["findings"]
                err = sum(1 for x in f if x["severity"] == "error")
                warn = len(f) - err
                lint[d["id"]] = -(err + 0.5 * warn) / w
            if os.path.exists(jp):
                j = json.load(open(jp))
                jev[d["id"]] = -(len(j["fails"]) + 0.5 * len(j.get("advisory", []))) / w
                # Every Jev score over its paragraph count, as a softer slop measure.
                ps = [max(s["scores"].values()) for s in j.get("scores", []) if s.get("scores")]
                jevp[d["id"]] = -sum(ps) / len(ps) if ps else 0
        scores["lint (minus findings per 100 words)"] = lint
        scores["jev (minus flags per 100 words)"] = jev
        scores["jev (minus mean top score per paragraph)"] = jevp
    if a.owner_ledes:
        ids = [d["id"] for d in items]
        out = {}
        for i, nid in enumerate(ids):
            p = os.path.join(a.owner_ledes, f"line-{i + 1}.verdict.json")
            if os.path.exists(p):
                v = verdict(p)
                out[nid] = 1 if v and v.get("verdict") == "approve" else 0
        scores["owner line judge on the first paragraph"] = out
    if a.old_csv:
        old = {}
        for r in csv.DictReader(open(a.old_csv)):
            vals = [float(r[k]) for k in ("judge_claude", "judge_gpt") if r.get(k)]
            if vals:
                old[r["node_id"]] = sum(vals) / len(vals)
        scores["earlier writing-tree judge"] = old
    for k, dirs in (a.named or {}).items():
        out = {}
        for d in items:
            vs = [verdict(os.path.join(x, d["id"] + ".verdict.json")) for x in dirs if os.path.exists(os.path.join(x, d["id"] + ".verdict.json"))]
            # The chance of a like ranks drafts; a verdict without one falls back to its vote.
            vs = [float(v["like"]) / 100 if v.get("like") is not None else float(v["vote"]) for v in vs if v and "vote" in v]
            if vs:
                out[d["id"]] = sum(vs) / len(vs)
        scores[k] = out
    return scores


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--labels", required=True)
    ap.add_argument("--cache")
    ap.add_argument("--draft-judge", action="append", default=[], help="NAME=dir1,dir2 or dir")
    ap.add_argument("--owner-ledes")
    ap.add_argument("--old-csv")
    ap.add_argument("--json")
    a = ap.parse_args()
    a.named = {}
    for spec in a.draft_judge:
        name, _, dirs = spec.rpartition("=")
        a.named[name or "owner draft judge"] = dirs.split(",")
    items = load_jsonl(a.labels)
    scores = judges_for(items, a)
    result = {"labels": a.labels, "judges": {}, "rows": []}
    splits = sorted({d["split"] for d in items}) + ["all"]
    print(f"{'judge':48} {'split':8} {'n':>3} {'spearman':>8} {'pairwise':>8} {'auc':>6}")
    for name, s in scores.items():
        result["judges"][name] = {}
        for sp in splits:
            ds = [d for d in items if (sp == "all" or d["split"] == sp) and d["id"] in s]
            if len(ds) < 3:
                continue
            m = agreement([s[d["id"]] for d in ds], [d["vote"] for d in ds])
            result["judges"][name][sp] = m
            f = lambda v: "n/a" if v is None else f"{v:.2f}"
            print(f"{name:48} {sp:8} {m['n']:>3} {f(m['spearman']):>8} {f(m['pairwise']):>8} {f(m['auc']):>6}")
    for d in items:
        result["rows"].append({"id": d["id"], "split": d["split"], "piece": d["piece"], "path": d["path"], "writer": d.get("writer"),
                               "vote": d["vote"], "text": d["text"], "notes": d.get("notes", []),
                               "scores": {k: s.get(d["id"]) for k, s in scores.items()}})
    if a.json:
        json.dump(result, open(a.json, "w"), indent=1, ensure_ascii=False)


if __name__ == "__main__":
    main()
