#!/bin/bash
# Score every judge against the owner's writing-tree votes, end to end. See docs/tools/owner-draft.md.
#
#   tools/owner-draft/run.sh --out <dir> --tree "<tree name>" --app <app> --channel <channel> --profile <laze profile>
#        [--split paths|heldout] [--labels <drafts.jsonl>] [--verdicts "<name>=<dir>[,<dir>]"]... [--rename "Old=New"]... [--no-jev]
#
# Reads the app's nodes and votes (read only), builds labels (or takes --labels), runs the lint and the Jev
# judge on each draft (needs TYPESAFE_API_KEY, else --no-jev), adds any other judge's <id>.verdict.json dirs
# given with --verdicts ({"vote": -3..3} or {"like": 0..100}), scores them all and logs the run to LangWatch
# when LANGWATCH_API_KEY is set.
# Every step keeps what it already wrote under --out, so a rerun only does what is missing.
set -euo pipefail
REPO=$(cd "$(dirname "$0")/../.." && pwd)
OUT= TREE= APP= CHANNEL= PROFILE= SPLIT=paths LABELS= JEV=1 VERDICTS=() RENAME=()
while [ $# -gt 0 ]; do
  case $1 in
    --out) OUT=$2; shift 2;; --tree) TREE=$2; shift 2;; --app) APP=$2; shift 2;; --channel) CHANNEL=$2; shift 2;;
    --profile) PROFILE=$2; shift 2;; --split) SPLIT=$2; shift 2;; --labels) LABELS=$2; shift 2;;
    --verdicts) VERDICTS+=(--draft-judge "$2"); shift 2;; --rename) RENAME+=(--rename "$2"); shift 2;; --no-jev) JEV=0; shift;;
    *) echo "unknown option $1" >&2; exit 2;;
  esac
done
[ -n "$OUT" ] || { echo "--out is required" >&2; exit 2; }
mkdir -p "$OUT"
OUT=$(cd "$OUT" && pwd)
export INKLING_NO_UPDATE=1

fetch() {  # fetch <collection>: every page of an app collection, as one JSON array
  local col=$1 page=1 total=1
  echo "[]" > "$OUT/$col.json"
  while [ "$page" -le "$total" ]; do
    laze app records list "$col" --app "$APP" --profile "$PROFILE" --channel "$CHANNEL" --json --page "$page" > "$OUT/$col.page.json"
    total=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["totalPages"])' "$OUT/$col.page.json")
    python3 -c 'import json,sys;a=json.load(open(sys.argv[1]));a+=json.load(open(sys.argv[2]))["items"];json.dump(a,open(sys.argv[1],"w"))' "$OUT/$col.json" "$OUT/$col.page.json"
    page=$((page + 1))
  done
  rm -f "$OUT/$col.page.json"
}

if [ -z "$LABELS" ]; then
  [ -n "$TREE" ] && [ -n "$APP" ] && [ -n "$CHANNEL" ] && [ -n "$PROFILE" ] || { echo "without --labels, --tree --app --channel and --profile are required" >&2; exit 2; }
  [ -s "$OUT/nodes.json" ] || fetch nodes
  [ -s "$OUT/votes.json" ] || fetch votes
  LABELS=$OUT/drafts.jsonl
  python3 "$REPO/tools/owner-draft/build.py" --nodes "$OUT/nodes.json" --votes "$OUT/votes.json" --tree "$TREE" --split "$SPLIT" "${RENAME[@]}" --drafts "$LABELS" --lines "$OUT/lines.jsonl"
fi

mkdir -p "$OUT/drafts" "$OUT/cache/lint" "$OUT/cache/jev"
python3 - "$LABELS" "$OUT/drafts" <<'PY'
import json, sys
for l in open(sys.argv[1]):
    if l.strip():
        d = json.loads(l)
        open(f"{sys.argv[2]}/{d['id']}.md", "w").write(d["text"] + "\n")
PY

AUD="engineers and founders who work with AI coding agents, reading on X, YouTube or a blog"
python3 -c 'import json,sys
for l in open(sys.argv[1]):
    if l.strip(): d=json.loads(l); print(d["id"], d["piece"])' "$LABELS" | while read -r id piece; do
  mode=post; case $piece in *script*) mode=script;; esac
  [ -s "$OUT/cache/lint/$id.json" ] || node "$REPO/bin/inkling.mjs" check "$OUT/drafts/$id.md" --mode $mode --lint-only --json > "$OUT/cache/lint/$id.json" 2>/dev/null || true
  if [ "$JEV" = 1 ] && [ ! -s "$OUT/cache/jev/$id.json" ]; then
    node "$REPO/bin/inkling.mjs" judge "$OUT/drafts/$id.md" --mode $mode --audience "$AUD" --json > "$OUT/cache/jev/$id.tmp" 2>/dev/null || true
    python3 -c 'import json,sys;json.load(open(sys.argv[1]))' "$OUT/cache/jev/$id.tmp" 2>/dev/null && mv "$OUT/cache/jev/$id.tmp" "$OUT/cache/jev/$id.json" || rm -f "$OUT/cache/jev/$id.tmp"
  fi
done

python3 "$REPO/tools/owner-draft/score.py" --labels "$LABELS" --cache "$OUT/cache" "${VERDICTS[@]}" --json "$OUT/run.json" | tee "$OUT/scores.txt"
node "$REPO/bin/inkling.mjs" langwatch log owner-drafts "$OUT/run.json" || true
