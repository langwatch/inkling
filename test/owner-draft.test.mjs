import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ownerDraftRows, repoDatasets } from "../src/lw-inkling.mjs";

const jsonl = (f) => readFileSync(new URL(`../calibration/${f}`, import.meta.url), "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const drafts = jsonl("owner-drafts.jsonl");
const lines = jsonl("owner-draft-lines.jsonl");

test("the owner's draft votes are split by direction, with likes and downs on both sides", () => {
  assert.equal(new Set(drafts.map((d) => d.id)).size, drafts.length);
  const splitOf = new Map();
  for (const d of drafts) {
    for (const k of ["id", "piece", "path", "text", "split"]) assert.ok(d[k], `${d.id} needs ${k}`);
    assert.ok(d.vote >= -3 && d.vote <= 3, d.id);
    const dir = `${d.piece}/${d.path}`;
    if (splitOf.has(dir)) assert.equal(splitOf.get(dir), d.split, `${dir} sits in both splits`);
    splitOf.set(dir, d.split);
  }
  for (const split of ["train", "heldout"]) {
    const ds = drafts.filter((d) => d.split === split);
    assert.ok(ds.filter((d) => d.vote > 0).length >= 5, `${split} likes`);
    assert.ok(ds.filter((d) => d.vote < 0).length >= 10, `${split} downs`);
  }
});

test("every line vote points at a labelled draft and keeps the draft's split", () => {
  const byId = new Map(drafts.map((d) => [d.id, d]));
  for (const l of lines) {
    assert.ok(byId.has(l.node), l.id);
    assert.equal(l.split, byId.get(l.node).split);
    assert.ok(byId.get(l.node).text.replace(/\s+/g, " ").includes(l.text.replace(/\s+/g, " ").trim().slice(0, 40)), `${l.id} text is in its draft`);
  }
});

test("the owner draft votes sync as a LangWatch dataset", () => {
  const ds = repoDatasets().find((d) => d.name === "inkling-owner-drafts");
  assert.equal(ds.entries.length, drafts.length);
});

test("a scoring run becomes one LangWatch row per draft plus metric rows", () => {
  const rows = ownerDraftRows({
    judges: { jev: { heldout: { n: 2, spearman: 1, pairwise: 1, auc: null } } },
    rows: [{ id: "a", split: "heldout", piece: "x", path: "p", vote: 1, text: "t", scores: { jev: -0.5, other: null } }],
  });
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].evaluations.map((e) => [e.name, e.score]), [["jev", -0.5]]);
  assert.deepEqual(rows[1].evaluations.map((e) => e.evaluator), ["spearman", "pairwise"]);
});
