// Sales emails: --mode message --page sales (docs/process/sales-email.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { RULES } from "../rules/index.mjs";
import { lint } from "../src/engine.mjs";
import { REWRITES, THRESHOLDS, WARN, verdict } from "../src/judge.mjs";
import { readReadersFile } from "../src/readers.mjs";

const SCRIPT = new URL("../judges/jev/jev_slop_v2.py", import.meta.url).pathname;
const QUESTIONS = ["told_back", "talks_down", "benefit_pitch", "pitch_email"];
const sales = (text, page) => lint({ text, mode: "message", page, rules: RULES }).map((h) => h.rule).filter((r) => r.startsWith("sales/"));

const GOOD = `Hey Priya, Tom,

The supplier form is in, Lena filled in the last page this morning! Anything finance wants to know, I'm the one to ask.

Shall we do 20 minutes this week to plan January? Pick a slot here: https://cal.example.com/sam

Tom, who on your team can set up the scanners with us?

And which depot are you and Priya starting with? Then I can book the van

Cheers,
Sam`;

test("a short direct email with a call link and one named ask each raises no sales rule", () => {
  assert.deepEqual(sales(GOOD, "sales"), []);
});

test("the sales rules run on page: sales only", () => {
  const text = "Hey Priya, just following up on my last message. Worth a quick chat?";
  assert.deepEqual(sales(text, "sales").sort(), ["sales/empty-call-ask", "sales/no-news-follow-up"]);
  assert.deepEqual(sales(text), []);
  assert.deepEqual(sales(text, "work"), []);
});

test("every sales question warns, with a threshold and a rewrite", () => {
  for (const q of QUESTIONS) assert.ok(WARN.has(q) && THRESHOLDS[q] && REWRITES[q], q);
});

for (const copy of [true, false]) {
  test(`the sales questions are asked with mode message and page sales only (copy ${copy})`, () => {
    const r = spawnSync("python3", ["-c", `
import importlib.util, io, json, os, sys
sp = importlib.util.spec_from_file_location("v2", sys.argv[1]); v2 = importlib.util.module_from_spec(sp); sp.loader.exec_module(v2)
def fake(state, qs, key):
    return {"answers": {k: {"noul": 0.9 if k in ("told_back", "pitch_email") else 0.1} for k in qs}, "usage": {"input_tokens": 1}}
v2.v1.ask_jev = fake
os.environ["TYPESAFE_API_KEY"] = "k"
text = sys.stdin.read()
def run(mode, page):
    sys.stdin = io.StringIO(text)
    return v2.run("-", checks="jev", jev=False, copy=${copy ? "True" : "False"}, narrator=True, mode=mode, page=page)
print(json.dumps({"sales": run("message", "sales"), "work": run("message", None), "post": run("post", "article"), "t": v2.SALES_THRESHOLDS}))`, SCRIPT], { encoding: "utf8", input: GOOD });
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    const seen = (run) => new Set(run.paragraphs.flatMap((p) => [...Object.keys(p.checks), ...Object.keys(p.probs ?? {})]).filter((k) => QUESTIONS.includes(k)));
    assert.deepEqual([...seen(out.sales)].sort(), [...QUESTIONS].sort());
    assert.equal(out.sales.paragraphs[0].checks.pitch_email.p, 0.9);
    assert.ok(out.sales.paragraphs.slice(1).every((p) => !("pitch_email" in p.checks)), "asked once, of the whole email");
    const edges = (run) => run.paragraphs.flatMap((p) => Object.keys(p.checks)).filter((k) => k === "weak_opening" || k === "weak_ending");
    assert.deepEqual(edges(out.sales), []);
    if (!copy) assert.deepEqual(edges(out.work), ["weak_opening", "weak_ending"]);
    assert.equal(seen(out.work).size + seen(out.post).size, 0);
    for (const [k, v] of Object.entries(out.t)) assert.equal(THRESHOLDS[k], v, k);
  });
}

test("page: sales in a readers file is warm, needs no audience and leaves known names alone", () => {
  const spec = join(mkdtempSync(join(tmpdir(), "inkling-sales-")), "r.yaml");
  writeFileSync(spec, "page: sales\npersonas:\n  - id: buyer\n    background: Runs the depot team and was on both calls.\nexpectations: []\n");
  const r = readReadersFile(spec);
  assert.ok(r.expectations.some((e) => e.id === "known_terms_left_alone"));
  assert.ok(!r.expectations.some((e) => e.id === "names_explained"));
});

test("a sales email may open a sentence with So and carry two exclamation marks", () => {
  const rules = (text, page) => lint({ text, mode: "message", page, rules: RULES }).map((h) => h.rule);
  const two = "Hey Priya,\n\nThe supplier form is in!\n\nSo we can book the van now.\n\nHappy New Year!";
  const found = (text, page) => rules(text, page).filter((r) => r === "narrator/so-opener" || r === "punctuation/exclamation-marks").sort();
  assert.deepEqual(found(two, "sales"), []);
  assert.deepEqual(found(two, "work"), ["narrator/so-opener", "punctuation/exclamation-marks"]);
  assert.deepEqual(found(`${two}\n\nSee you soon!`, "sales"), ["punctuation/exclamation-marks"]);
});

test("modal_hedge warns on a sales page and fails elsewhere", () => {
  const report = { paragraphs: [{ n: 1, text: "I can help your team with the scanners.", checks: { modal_hedge: { p: 0.9 } }, tics: {}, regex: [] }] };
  const sold = verdict(report, null, null, { mode: "message", page: "sales" });
  assert.equal(sold.pass, true);
  assert.deepEqual(sold.advisory.map((f) => f.why), ["advisory on a sales page"]);
  assert.equal(verdict(report, null, null, { mode: "message", page: "work" }).pass, false);
  assert.equal(verdict(report, null, null, { mode: "message" }).pass, false);
});
