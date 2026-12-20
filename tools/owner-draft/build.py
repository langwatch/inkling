#!/usr/bin/env python3
"""Turn writing-tree app records (nodes and the owner's votes) into labelled drafts and lines.

Usage:
  build.py --nodes nodes.json --votes votes.json --tree "Persistent agents" --drafts out.jsonl --lines out-lines.jsonl
           [--split paths|heldout] [--rename "Old=New"]...

One draft row per voted text node: his last vote on the whole node, else the mean of his votes on lines in
it. One line row per vote on a line. --split paths (the default) splits by direction (piece/path), stratified
by quality: the directions ranked by their mean vote (ties by SHA-256 of the name), and the 2nd and 4th of
every 5 go to held-out, about 40%. --split heldout puts every row in held-out, for a tree that only tests.
--rename "Old Name=New Name" (repeatable, applied in order) replaces names in texts and notes, so the labels
name no real person or company outside the products the repo is about.
See docs/tools/owner-draft.md.
"""
import argparse, collections, hashlib, json


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--nodes", required=True)
    ap.add_argument("--votes", required=True)
    ap.add_argument("--tree", required=True)
    ap.add_argument("--drafts", required=True)
    ap.add_argument("--lines", required=True)
    ap.add_argument("--split", default="paths", choices=["paths", "heldout"])
    ap.add_argument("--rename", action="append", default=[])
    a = ap.parse_args()
    pairs = [r.split("=", 1) for r in a.rename]

    def clean(t):
        for old, new in pairs:
            t = t.replace(old, new)
        return t
    nodes = {i["id"]: i for i in json.load(open(a.nodes))}
    votes = [x for x in json.load(open(a.votes))
             if x["node_id"] in nodes and nodes[x["node_id"]]["kind"] == "opening" and nodes[x["node_id"]].get("tree") == a.tree]
    votes.sort(key=lambda x: x["created_at"])
    by = collections.defaultdict(list)
    for x in votes:
        by[x["node_id"]].append(x)
    is_line = lambda x: bool((x.get("span_text") or "").strip())

    def node_vote(xs):
        whole = [x for x in xs if not is_line(x)]
        if whole:
            return whole[-1]["value"], "whole"
        return round(sum(x["value"] for x in xs) / len(xs), 2), "span-mean"

    per_dir = collections.defaultdict(list)
    for nid, xs in by.items():
        per_dir[(nodes[nid]["piece"], nodes[nid]["path"])].append(node_vote(xs)[0])
    ranked = sorted(per_dir, key=lambda k: (sum(per_dir[k]) / len(per_dir[k]), hashlib.sha256("/".join(k).encode()).hexdigest()))
    split = {k: ("heldout" if a.split == "heldout" or i % 5 in (1, 3) else "train") for i, k in enumerate(ranked)}

    drafts, lines = [], []
    for nid, xs in by.items():
        node = nodes[nid]
        vote, source = node_vote(xs)
        sp = split[(node["piece"], node["path"])]
        spans = [x for x in xs if is_line(x)]
        drafts.append({"id": nid, "tree": a.tree, "piece": node["piece"], "path": node["path"], "writer": node.get("writer"),
                       "text": clean(node["text"]), "vote": vote, "vote_source": source,
                       "notes": [clean(x["note"]) for x in xs if not is_line(x) and x.get("note")],
                       "span_votes": [{"value": x["value"], "text": clean(x["span_text"]), "note": clean(x.get("note") or "")} for x in spans],
                       "split": sp, "source": "writing-tree app, owner blind votes"})
        for x in spans:
            lines.append({"id": x["id"], "node": nid, "piece": node["piece"], "path": node["path"], "writer": node.get("writer"),
                          "text": clean(x["span_text"]), "vote": x["value"], "note": clean(x.get("note") or ""), "split": sp})
    for path, rows in ((a.drafts, drafts), (a.lines, lines)):
        with open(path, "w") as f:
            for r in sorted(rows, key=lambda r: r["id"]):
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
    c = collections.Counter((d["split"], "like" if d["vote"] > 0 else "down" if d["vote"] < 0 else "meh") for d in drafts)
    print(f"{len(drafts)} drafts, {len(lines)} lines; " + ", ".join(f"{k[0]} {k[1]} {v}" for k, v in sorted(c.items())))
    print("held-out directions: " + ", ".join("/".join(k) for k in ranked if split[k] == "heldout"))


if __name__ == "__main__":
    main()
