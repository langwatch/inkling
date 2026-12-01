// Which judge flags fail and which advise, by mode, and owner-written lines: marked with their source, kept, advisory.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { verdict, formatVerdict, advisoryWhy, judgeInput, ownerLines, THRESHOLDS, REWRITES } from "../src/judge.mjs";
import { lint } from "../src/engine.mjs";
import { selectRules } from "../rules/index.mjs";
import { readOwnedCandidates } from "../src/owner-judge.mjs";

const SCRIPT = new URL("../judges/jev/jev_slop_v2.py", import.meta.url).pathname;
const para = (checks) => ({ paragraphs: [{ n: 1, text: "A line.", tics: {}, regex: [], checks: Object.fromEntries(Object.entries(checks).map(([k, p]) => [k, { p, quote: "A line." }])) }] });
const flags = (v) => ({ fails: v.fails.map((f) => f.flag).sort(), advisory: v.advisory.map((f) => f.flag).sort() });

test("in a script of 3 or more paragraphs the real opening and ending fail; a tagline fails from 0.75", () => {
  const p = (n, checks) => ({ n, text: "A line.", tics: {}, regex: [], checks: Object.fromEntries(Object.entries(checks).map(([k, v]) => [k, { p: v, quote: "A line." }])) });
  const three = { paragraphs: [p(1, { weak_opening: 0.9 }), p(2, { fragment_tagline: 0.8 }), p(3, { weak_ending: 0.9, fragment_tagline: 0.7 })] };
  const v = verdict(three, null, null, { mode: "script" });
  assert.deepEqual(v.fails.map((f) => [f.n, f.flag]), [[1, "weak_opening"], [2, "fragment_tagline"], [3, "weak_ending"]]);
  assert.deepEqual(v.advisory.map((f) => [f.n, f.flag, f.why]), [[3, "fragment_tagline", "advisory in script mode below 0.75"]]);
  const two = { paragraphs: [p(1, { weak_opening: 0.9 }), p(2, { weak_ending: 0.9 })] };
  assert.deepEqual(verdict(two, null, null, { mode: "script" }).advisory.map((f) => f.why), ["advisory in script mode below 3 paragraphs", "advisory in script mode below 3 paragraphs"]);
});

test("on a single script line the opening, ending and a mid tagline score advise; scenes, mirrored pairs, sources and gaps still fail", () => {
  const report = para({ weak_opening: 0.9, weak_ending: 0.9, fragment_tagline: 0.7, invented_scene: 0.9, mirrored_pair: 0.9, unnamed_source: 0.9, context_gap: 0.9 });
  assert.deepEqual(flags(verdict(report, null, null, { mode: "script" })), {
    fails: ["context_gap", "invented_scene", "mirrored_pair", "unnamed_source"],
    advisory: ["fragment_tagline", "weak_ending", "weak_opening"],
  });
  assert.deepEqual(flags(verdict(report, null, null, { mode: "post" })).fails, ["fragment_tagline", "invented_scene", "mirrored_pair", "unnamed_source", "weak_ending", "weak_opening"]);
  assert.match(formatVerdict(verdict(report, null, null, { mode: "script" })), /jev\/weak_opening {2}advisory: advisory in script mode below 3 paragraphs \(0\.90; threshold 0\.7\)/);
});

test("copy checks fail only in ads, x and deck; unsurprising advises in every mode", () => {
  const report = para({ writer_side: 1, crammed_claims: 1, unsurprising: 1 });
  for (const mode of ["ads", "x", "deck"]) assert.deepEqual(flags(verdict(report, null, null, { mode })), { fails: ["crammed_claims", "writer_side"], advisory: ["unsurprising"] }, mode);
  for (const mode of ["post", "script", "landing", "docs"]) assert.deepEqual(flags(verdict(report, null, null, { mode })).fails, [], mode);
  assert.equal(advisoryWhy("unsurprising", null), "advisory until recalibrated");
});

test("context_gap blocks where a viewer meets a line once and cold, and advises in prose", () => {
  assert.ok(THRESHOLDS.context_gap && REWRITES.context_gap);
  for (const mode of ["script", "ads", "x", "deck", "landing"]) assert.equal(advisoryWhy("context_gap", mode), null, mode);
  for (const mode of ["post", "docs", "message"]) assert.match(advisoryWhy("context_gap", mode), /advisory/, mode);
});

test("a line under an owner marker with its source keeps every flag, as advisory, naming the source", () => {
  const raw = "<!-- inkling-owner: his message in the launch review thread, 29 Nov -->\nSo LangWatch reads every conversation.\n\nOn Tuesday your team ships an agent.\n";
  const owners = ownerLines(raw);
  assert.deepEqual([...owners], [[2, "his message in the launch review thread, 29 Nov"]]);
  const { lines } = judgeInput(raw);
  assert.deepEqual(lines, [2, 4]);
  const report = { paragraphs: [1, 2].map((n) => ({ n, text: "x", tics: {}, regex: [], checks: { invented_scene: { p: 0.9, quote: "x" } } })) };
  const v = verdict(report, null, lines, { mode: "script", owners });
  assert.deepEqual(v.fails.map((f) => f.line), [4]);
  assert.deepEqual(v.advisory.map((f) => [f.line, f.why]), [[2, "owner-written (his message in the launch review thread, 29 Nov)"]]);
  const found = lint({ text: raw, mode: "script", rules: selectRules() });
  const so = found.find((f) => f.rule === "narrator/so-opener");
  assert.equal(so.severity, "warning");
  assert.equal(so.owner, "his message in the launch review thread, 29 Nov");
});

test("an owner marker without a source is an error and waives nothing", () => {
  const found = lint({ text: "<!-- inkling-owner: mine -->\nSo LangWatch reads every conversation.\n", mode: "script", rules: selectRules() });
  assert.ok(found.some((f) => f.rule === "inkling/owner-marker" && f.severity === "error"));
  assert.equal(found.find((f) => f.rule === "narrator/so-opener").severity, "error");
  assert.equal(ownerLines("<!-- inkling-owner -->\nSo it is.\n").size, 0);
});

test("Jev never reads inkling comments, and paragraph lines stay where they were", () => {
  const { text, lines } = judgeInput("<!-- inkling-waive closer: kept -->\nFirst.\n\n<!-- inkling-owner: the owner's call notes, 12 Nov -->\nSecond.\n");
  assert.ok(!text.includes("inkling-"));
  assert.deepEqual(lines, [2, 5]);
});

test("owner judge candidates carry their owner marker only when it names a source", () => {
  const f = join(mkdtempSync(join(tmpdir(), "inkling-owned-")), "lines.txt");
  writeFileSync(f, "<!-- inkling-owner: his voice note in the launch thread -->\nHis line\nAn agent line\n<!-- inkling-owner: me -->\nUnsourced line\n");
  assert.deepEqual(readOwnedCandidates(f), [
    { line: "His line", owner: "his voice note in the launch thread" },
    { line: "An agent line", owner: null },
    { line: "Unsourced line", owner: null },
  ]);
});

const py = (body) => spawnSync("python3", ["-c", `
import importlib.util, json, sys
sp = importlib.util.spec_from_file_location("v2", sys.argv[1]); v2 = importlib.util.module_from_spec(sp); sp.loader.exec_module(v2)
${body}`, SCRIPT], { encoding: "utf8" });

test("contrast_and blocks in script, ads, x, deck and landing, and advises in prose", () => {
  assert.equal(THRESHOLDS.contrast_and, 0.8);
  assert.match(REWRITES.contrast_and, /but/);
  for (const mode of ["script", "ads", "x", "deck", "landing"]) assert.equal(advisoryWhy("contrast_and", mode), null, mode);
  for (const mode of ["post", "docs", "message", "proposal"]) assert.match(advisoryWhy("contrast_and", mode), /advisory/, mode);
  const report = para({ contrast_and: 0.84 });
  assert.deepEqual(verdict(report, null, null, { mode: "ads" }).fails.map((f) => f.flag), ["contrast_and"]);
  const post = verdict(report, null, null, { mode: "post" });
  assert.equal(post.fails.length, 0);
  assert.deepEqual(post.advisory.map((f) => f.flag), ["contrast_and"]);
  assert.deepEqual(verdict(para({ contrast_and: 0.3 }), null, null, { mode: "ads" }).scores[0].scores, { contrast_and: 0.3 });
});

test("jev_slop --copy asks contrast_and of each line and lists its raw score", () => {
  const r = spawnSync("python3", ["-c", `
import importlib.util, json, os, sys
sp = importlib.util.spec_from_file_location("v2", sys.argv[1]); v2 = importlib.util.module_from_spec(sp); sp.loader.exec_module(v2)
def fake(state, qs, key):
    hit = "and working" in state
    return {"answers": {k: {"noul": (0.9 if hit else 0.2) if k == "contrast_and" else 0.1} for k in qs}, "usage": {"input_tokens": 1}}
v2.v1.ask_jev = fake
os.environ["TYPESAFE_API_KEY"] = "k"
print(json.dumps(v2.run("-", copy=True, jev=False)))`, SCRIPT], { encoding: "utf8", input: "Everyone got faster, and working together got harder.\nEveryone got faster, but working together got harder.\n" });
  assert.equal(r.status, 0, r.stderr);
  const [first, second] = JSON.parse(r.stdout).paragraphs;
  assert.equal(first.checks.contrast_and.p, 1.0);
  assert.equal(first.probs.contrast_and, 0.9);
  assert.ok(!("contrast_and" in second.checks));
  assert.equal(second.probs.contrast_and, 0.2);
});

test("the contrast_and fix of the brochure line passes the copy shape checks; real formulas still match", () => {
  const r = spawnSync("python3", ["-c", `
import importlib.util, json, sys
sp = importlib.util.spec_from_file_location("v2", sys.argv[1]); v2 = importlib.util.module_from_spec(sp); sp.loader.exec_module(v2)
lines = ["Everyone got productive, but collaborating got hard.", "Todo mundo ficou produtivo, mas ficou difícil colaborar.", "It is not a sandbox, but a team.", "Your agent doesn't need a sandbox. It needs a team."]
print(json.dumps({"regex": [v2.copy_regex(l) for l in lines], "formula": v2.COPY_DEFS["formula_shape"], "cram": v2.COPY_DEFS["crammed_claims"]}))`, SCRIPT], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const { regex, formula, cram } = JSON.parse(r.stdout);
  assert.deepEqual(regex.slice(0, 2), [{}, {}]);
  assert.ok(regex[2].formula_shape && regex[3].formula_shape);
  assert.match(formula, /NOT a hit for one sentence that states a situation and then its catch with an ordinary 'but' or 'mas'/);
  assert.match(cram, /one situation and its catch joined by 'but' or 'mas'/);
  // With Jev scoring the fixed line under every threshold, ads mode passes it.
  const v = verdict(para({ formula_shape: 0.12, crammed_claims: 0.08, contrast_and: 0.05 }), null, null, { mode: "ads" });
  assert.equal(v.pass, true);
});

test("problem_opening is asked only of a proposal's opening and always advises", () => {
  assert.equal(advisoryWhy("problem_opening", "proposal"), "advisory until calibrated");
  assert.ok(REWRITES.problem_opening);
  const v = verdict(para({ problem_opening: 0.95 }), null, null, { mode: "proposal" });
  assert.equal(v.pass, true);
  assert.deepEqual(v.advisory.map((f) => f.flag), ["problem_opening"]);
  for (const [input, copy] of [["# Support tickets keep piling up\n\nYour team answers the same questions every day, by hand, in three different tools, and the queue still grows each week.\n\nThe agent answers them for you, in your own help desk, from day one.\n", false], ["# Support tickets keep piling up\nYour team answers the same questions every day.\nThe agent answers them.\n", true]]) {
    const r = spawnSync("python3", ["-c", `
import importlib.util, json, os, sys
sp = importlib.util.spec_from_file_location("v2", sys.argv[1]); v2 = importlib.util.module_from_spec(sp); sp.loader.exec_module(v2)
seen = []
def fake(state, qs, key):
    seen.append([state, sorted(qs)])
    return {"answers": {k: {"noul": 0.9 if k == "problem_opening" else 0.1} for k in qs}, "usage": {"input_tokens": 1}}
v2.v1.ask_jev = fake
os.environ["TYPESAFE_API_KEY"] = "k"
prop = v2.run("-", checks="jev", jev=False, copy=${copy ? "True" : "False"}, mode="proposal")
post = v2.run("-", checks="jev", jev=False, copy=${copy ? "True" : "False"}, mode="post")
print(json.dumps({"prop": prop, "post": post, "seen": seen}))`, SCRIPT], { encoding: "utf8", input: input + "" });
    assert.equal(r.status, 0, r.stderr);
    const { prop, post, seen } = JSON.parse(r.stdout);
    assert.equal(prop.copy, copy);
    assert.equal(prop.paragraphs[0].checks.problem_opening.p, 0.9);
    assert.ok(prop.paragraphs[0].advisory.includes("problem_opening"));
    assert.ok(prop.paragraphs.slice(1).every((u) => !("problem_opening" in u.checks)), "only the opening is asked");
    assert.ok(post.paragraphs.every((u) => !("problem_opening" in u.checks)), "other modes are not asked");
    assert.equal(seen.filter(([, q]) => q.includes("problem_opening")).length, 1);
    assert.ok(seen.some(([s, q]) => q.includes("problem_opening") && s.includes("Support tickets") && s.includes("same questions")), "the heading is read with its lede");
  }
});

test("context_gap counts the lower of the score with the text before and the sentence alone, so context only clears a gap", () => {
  const r = py(`
states = []
def fake(state, qs, key):
    states.append((state, sorted(qs)))
    alone = not state.startswith("Context before")
    return {"answers": {k: {"noul": (0.9 if alone else 0.95) if k == "context_gap" else 0.1} for k in qs}, "usage": {"input_tokens": 1}}
v2.v1.ask_jev = fake
out, _ = v2.narrator_checks([{"text": "We built a search agent. Project Atlas rewrites it overnight."}], "k")
print(json.dumps({"out": out, "states": states, "t": v2.NARRATOR_THRESHOLDS}))`);
  assert.equal(r.status, 0, r.stderr);
  const { out, states, t } = JSON.parse(r.stdout);
  assert.equal(out[0].context_gap.p, 0.9);
  assert.deepEqual(states.filter(([s]) => !s.startsWith("Context")).map(([, q]) => q), [["context_gap", "contrast_and", "invented_scene", "undefined_subject", "unnamed_source"], ["context_gap"]]);
  for (const [k, v] of Object.entries(t)) assert.equal(THRESHOLDS[k], v, k);
});

test("a line judged alone gets its alone context_gap score from one call, and the verdict lists it under threshold", () => {
  const r = py(`
states = []
def fake(state, qs, key):
    states.append(state)
    return {"answers": {k: {"noul": 0.42 if k == "context_gap" else 0.1} for k in qs}, "usage": {"input_tokens": 1}}
v2.v1.ask_jev = fake
out, _ = v2.narrator_checks([{"text": "Project Atlas rewrites it overnight."}], "k")
print(json.dumps({"out": out, "states": states}))`);
  assert.equal(r.status, 0, r.stderr);
  const { out, states } = JSON.parse(r.stdout);
  assert.equal(states.length, 1);
  assert.doesNotMatch(states[0], /Context before/);
  assert.equal(out[0].context_gap.p, 0.42);
  const v = verdict({ paragraphs: [{ n: 1, text: "Project Atlas rewrites it overnight.", tics: {}, regex: [], checks: { context_gap: out[0].context_gap } }] }, null, [3], { mode: "script" });
  assert.equal(v.fails.length + v.advisory.length, 0);
  assert.deepEqual(v.scores, [{ n: 1, line: 3, scores: { context_gap: 0.42 } }]);
});

test("copy lines get invented_scene and context_gap, each line on its own, and unsurprising never lowers a line's score", () => {
  const r = spawnSync("python3", ["-c", `
import importlib.util, json, os, sys
sp = importlib.util.spec_from_file_location("v2", sys.argv[1]); v2 = importlib.util.module_from_spec(sp); sp.loader.exec_module(v2)
seen = []
def fake(state, qs, key):
    seen.append([state, sorted(qs)])
    return {"answers": {k: {"noul": 0.9 if k in ("invented_scene", "unsurprising") else 0.1} for k in qs}, "usage": {"input_tokens": 1}}
v2.v1.ask_jev = fake
os.environ["TYPESAFE_API_KEY"] = "k"
r = v2.run("-", copy=True, jev=False)
print(json.dumps({"r": r, "seen": seen}))`, SCRIPT], { encoding: "utf8", input: "Your manager forwards you a review.\nShip agents your team trusts.\n" });
  assert.equal(r.status, 0, r.stderr);
  const { r: report, seen } = JSON.parse(r.stdout);
  const narr = seen.filter(([, q]) => q.includes("context_gap"));
  assert.equal(narr.length, 2);
  assert.ok(narr.every(([s]) => s.startsWith("Sentence:")), "each copy line is judged with no text before");
  const [first] = report.paragraphs;
  assert.equal(first.checks.invented_scene.p, 1.0);
  assert.deepEqual(first.advisory, ["unsurprising"]);
  assert.equal(first.line_score, 10 - 1, "invented_scene costs a point, unsurprising none");
  assert.deepEqual(report.advisory_hits.unsurprising, [1, 2]);
  assert.ok(!("unsurprising" in report.named_hits));
});

test("jev_slop --copy reads the owner marker: that line's flags advise with the source, a short source waives nothing", () => {
  const r = spawnSync("python3", ["-c", `
import importlib.util, json, os, sys
sp = importlib.util.spec_from_file_location("v2", sys.argv[1]); v2 = importlib.util.module_from_spec(sp); sp.loader.exec_module(v2)
def fake(state, qs, key):
    return {"answers": {k: {"noul": 0.9 if k == "invented_scene" else 0.1} for k in qs}, "usage": {"input_tokens": 1}}
v2.v1.ask_jev = fake
os.environ["TYPESAFE_API_KEY"] = "k"
print(json.dumps(v2.run("-", copy=True, jev=False)))`, SCRIPT], { encoding: "utf8", input: "<!-- inkling-owner: his note in the launch review thread -->\nYour manager forwards you a review.\n<!-- inkling-owner: mine -->\nYour team ships on a Friday night.\n" });
  assert.equal(r.status, 0, r.stderr);
  const report = JSON.parse(r.stdout);
  assert.deepEqual(report.paragraphs.map((p) => p.text), ["Your manager forwards you a review.", "Your team ships on a Friday night."]);
  assert.equal(report.paragraphs[0].owner, "his note in the launch review thread");
  assert.ok(report.paragraphs[0].advisory.includes("invented_scene"));
  assert.equal(report.paragraphs[1].owner, null);
  assert.deepEqual(report.named_hits.invented_scene, [2]);
  assert.deepEqual(report.advisory_hits.invented_scene, [1]);
  assert.deepEqual(report.owner_marker_invalid, ["mine"]);
  assert.ok(report.paragraphs[0].line_score > report.paragraphs[1].line_score);
});

test("script/same-part-opener: three parts opening on one name fail, function words and direction labels do not count", () => {
  const rules = selectRules();
  const hits = (text) => lint({ text, mode: "script", rules }).filter((f) => f.rule === "script/same-part-opener");
  assert.equal(hits("Acme Search reads every ticket.\n\nAcme's model groups them by cause.\n\nAcme sends the top cause each morning.").length, 1);
  assert.equal(hits("We read every ticket.\n\nWe group them.\n\nWe send the top one.").length, 0);
  assert.equal(hits("**FACE**\nWe read the ticket.\n\n**FACE**\nIt groups them.\n\n**FACE**\nThen it sends one.").length, 0);
  assert.equal(hits("Acme reads every ticket.\n\nAcme groups them.").length, 0);
});
