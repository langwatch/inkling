import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { writePrompts, grade, skimView, readReadersFile, asRendered } from "../src/readers.mjs";
import { paidKeys, refuseIfPaid } from "../src/subscription.mjs";
import { clearJargon } from "./jargon-helper.mjs";

const FIX = new URL("./fixtures/readers/", import.meta.url).pathname;
const draft = join(FIX, "draft.md");
const file = join(FIX, "draft.readers.yaml");
const fresh = () => mkdtempSync(join(tmpdir(), "inkling-readers-"));

test("readers file parses from YAML", () => {
  const spec = readReadersFile(file);
  assert.deepEqual(spec.personas.map((p) => p.id), ["engineer", "skimmer"]);
  assert.equal(spec.expectations.length, 5);
  assert.ok(spec.expectations.some((e) => e.id === "names_explained" && e.core));
  assert.equal(spec.context.arrived_from, "a link in a Hacker News comment");
  assert.ok(spec.questions.length >= 5);
});

test("prompts are self-contained, one per persona", () => {
  const out = fresh();
  const { prompts, textChecks } = writePrompts({ draft, readersFile: file, out });
  assert.equal(prompts.length, 2);
  const engineer = readFileSync(join(out, "engineer.prompt.md"), "utf8");
  assert.match(engineer, /A senior engineer/);
  assert.match(engineer, /Each agent gets its own small VM/);
  assert.match(engineer, /Do not read files, search or research/);
  assert.match(engineer, /numbered like the questions/);
  assert.match(engineer, /Who wrote it: a two-person startup/);
  assert.match(engineer, /Where you came from: a link in a Hacker News comment/);
  assert.doesNotMatch(engineer, /doubts|eyebrow/i, "no question primes fault-finding");
  const skimmer = readFileSync(join(out, "skimmer.prompt.md"), "utf8");
  assert.match(skimmer, /Where you came from: a post shared on X/);
  assert.doesNotMatch(skimmer, /sleeps when idle/, "the skimmer sees only first sentences");
  assert.deepEqual(textChecks.map((c) => [c.id, c.pass]), [["no_hedge_headline", true]]);
});

test("README HTML renders as the reader sees it", () => {
  const md = '<p align="center">\n  <img src="i.png" alt="a sloth at a desk">\n</p>\n\n<h1 align="center">Inkling</h1>\n\n<p align="center">\n  Inkling: a writing framework.<br>\n  Second line.\n</p>\n\nAgents write bad copy. More here.\n\n## Why\n\nBecause.';
  assert.equal(skimView(md), "# Inkling\n\nInkling: a writing framework.\nSecond line.\n\nAgents write bad copy.\n\n## Why\n\nBecause.");
  assert.match(asRendered(md), /^\[Image: a sloth at a desk\]/);
});

test("skim view keeps title, subtitle, headings and first sentences", () => {
  const view = skimView("# T\n\nSub.\n\n## H\n\nOne. Two.");
  assert.equal(view, "# T\n\nSub.\n\n## H\n\nOne.");
});

test("grade asks for answers, then verdicts, then reports with doubt classes", () => {
  const out = fresh();
  writePrompts({ draft, readersFile: file, out });
  let state = grade(clearJargon(out));
  assert.equal(state.stage, "answers");
  writeFileSync(join(out, "engineer.answer.md"), "1. A VM per agent.\n5. How was the wake time measured?");
  writeFileSync(join(out, "skimmer.answer.md"), "1. Agents without a sandbox.\n5. Reads like an ad.");
  state = grade(clearJargon(out));
  assert.equal(state.stage, "verdicts");
  assert.ok(existsSync(join(out, "engineer.judge.prompt.md")));
  const judge = readFileSync(join(out, "engineer.judge.prompt.md"), "utf8");
  assert.match(judge, /trust_breaking/);
  assert.doesNotMatch(judge, /no_hedge_headline/, "regex checks never go to the model");
  writeFileSync(join(out, "engineer.verdict.json"), JSON.stringify({
    grades: [{ id: "what_is_it", pass: true, evidence: "A VM per agent" }, { id: "next_action", pass: true, evidence: "try it" }],
    doubts: [{ quote: "How was the wake time measured?", class: "skepticism" }, { quote: "Which teams run this?", class: "content_gap" }],
  }));
  writeFileSync(join(out, "skimmer.verdict.json"), "```json\n" + JSON.stringify({
    grades: [{ id: "what_is_it", pass: true, evidence: "Agents without a sandbox" }],
    doubts: [],
  }) + "\n```");
  state = grade(clearJargon(out));
  assert.equal(state.failed, 0, state.report);
  assert.match(state.report, /0 trust-breaking, 1 skepticism, 1 content gaps/);
  assert.match(state.report, /content gaps \(evidence to collect, not draft failures\)/);
  assert.match(state.report, /ALL PASS/);
  assert.match(state.report, /core expectations pass: stop editing/);
});

test("a missed nice-to-have still says stop editing when core passes", () => {
  const out = fresh();
  writePrompts({ draft, readersFile: file, out });
  for (const id of ["engineer", "skimmer"]) {
    writeFileSync(join(out, `${id}.answer.md`), "1. A VM per agent.");
    writeFileSync(join(out, `${id}.verdict.json`), JSON.stringify({ grades: [{ id: "what_is_it", pass: true }, { id: "favourite_line", pass: false }], doubts: [] }));
  }
  const state = grade(clearJargon(out));
  assert.equal(state.failed, 2);
  assert.equal(state.coreFailed, 0);
  assert.match(state.report, /core expectations pass: stop editing/);
});

test("a trust-breaking doubt fails the run", () => {
  const out = fresh();
  writePrompts({ draft, readersFile: file, out });
  for (const id of ["engineer", "skimmer"]) {
    writeFileSync(join(out, `${id}.answer.md`), "1. Something.");
    writeFileSync(join(out, `${id}.verdict.json`), JSON.stringify({ grades: [], doubts: id === "skimmer" ? [{ quote: "Reads like an ad", class: "trust_breaking" }] : [] }));
  }
  const state = grade(clearJargon(out));
  assert.equal(state.failed, 1);
  assert.match(state.report, /FAIL doubt \(trust_breaking\)/);
  assert.doesNotMatch(state.report, /stop editing/);
});

test("paid API keys are detected and refused", () => {
  assert.deepEqual(paidKeys({ ANTHROPIC_API_KEY: "x", HOME: "/h", OPENAI_BASE_URL: "u", TYPESAFE_API_KEY: "jev" }), ["ANTHROPIC_API_KEY", "OPENAI_BASE_URL"]);
  assert.equal(refuseIfPaid("readers", { HOME: "/h" }), null);
  assert.match(refuseIfPaid("readers run", { ANTHROPIC_API_KEY: "x" }), /env -u ANTHROPIC_API_KEY inkling readers run/);
});

test("the CLI refuses readers and prefer with a paid key set", () => {
  const bin = new URL("../bin/inkling.mjs", import.meta.url).pathname;
  for (const args of [["readers", "prompts", draft, file, "--out", fresh()], ["prefer", "grade", fresh()]]) {
    const r = spawnSync(process.execPath, [bin, ...args], { env: { ...process.env, ANTHROPIC_API_KEY: "sk-test" }, encoding: "utf8" });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /subscription only/);
  }
});

test("asRendered hides HTML comments the way GitHub does", () => {
  const out = asRendered("Intro\n\n<!-- inkling-ignore x: reason -->\n> Quote");
  assert.ok(!out.includes("inkling-ignore"));
  assert.ok(out.includes("> Quote"));
});

test("skimView keeps a quoted sentence inside the first sentence", () => {
  const out = skimView(`# T\n\nSub\n\n## H\n\nAgents reach for shapes such as "doesn't need X. It needs Y." A founder rejected one.`);
  assert.ok(out.includes(`"doesn't need X. It needs Y."`));
  assert.ok(!out.includes("A founder"));
});

test("readers are cold by default: a visitor from search with other results open", () => {
  const out = fresh();
  writePrompts({ draft, readersFile: file, out });
  const prompt = readFileSync(join(out, "engineer.prompt.md"), "utf8");
  assert.match(prompt, /You arrived cold/);
  assert.doesNotMatch(prompt, /mostly generous/);
});

test("a warm audience reads generously", () => {
  const out = fresh();
  writePrompts({ draft, readersFile: join(FIX, "warm.readers.yaml"), out });
  const prompt = readFileSync(join(out, "subscriber.prompt.md"), "utf8");
  assert.match(prompt, /mostly generous/);
  assert.doesNotMatch(prompt, /You arrived cold/);
});

test("an unknown stance is refused", () => {
  const dir = fresh();
  const bad = join(dir, "bad.readers.yaml");
  writeFileSync(bad, "audience:\n  product: acme\nstance: friendly\npersonas:\n  - id: a\n    segment: reader\n    background: b\nexpectations: []\n");
  assert.throws(() => readReadersFile(bad), /unknown stance friendly/);
});

test("named competitors put the other results beside the page and ask which one the reader picks", () => {
  const spec = readReadersFile(join(FIX, "landing.readers.yaml"));
  assert.equal(spec.competitors[0].name, "Acme Remote Agents");
  assert.ok(spec.questions.some((q) => /which one would you sign up on/.test(q)));
  assert.ok(spec.questions.some((q) => /real company with a real product/.test(q)));
  const out = fresh();
  writePrompts({ draft, readersFile: join(FIX, "landing.readers.yaml"), out });
  const prompt = readFileSync(join(out, "dev.prompt.md"), "utf8");
  assert.match(prompt, /<other result name="Acme Remote Agents" url="https:\/\/acme.example\/claude-code">/);
  assert.match(prompt, /Run Claude Code on our servers/);
  assert.match(prompt, /What you searched for: claude code cloud/);
});

test("competitors without the search they came from are refused", () => {
  const dir = fresh();
  writeFileSync(join(dir, "c.txt"), "x");
  const bad = join(dir, "bad.readers.yaml");
  writeFileSync(bad, "audience:\n  product: acme\ncompetitors:\n  - name: X\n    file: c.txt\npersonas:\n  - id: a\n    segment: reader\n    background: b\nexpectations: []\n");
  assert.throws(() => readReadersFile(bad), /context.search/);
});

test("the grader sees what a skim reader saw and asks for a quoted line", () => {
  const out = fresh();
  writePrompts({ draft, readersFile: file, out });
  for (const id of ["engineer", "skimmer"]) writeFileSync(join(out, `${id}.answer.md`), "1. A thing.\n");
  grade(clearJargon(out));
  const skim = readFileSync(join(out, "skimmer.judge.prompt.md"), "utf8");
  assert.match(skim, /This reader only skimmed\. Everything they saw:/);
  assert.match(skim, /beyond the skim view/);
  assert.doesNotMatch(readFileSync(join(out, "engineer.judge.prompt.md"), "utf8"), /only skimmed/);
  assert.match(skim, /naming a section or retelling the idea is no quote/);
  assert.match(readFileSync(join(out, "engineer.prompt.md"), "utf8"), /read twice or that sounded odd/);
});

test("--runs reads each persona N times and fails only what at least half the runs agree on", () => {
  const out = fresh();
  const { prompts } = writePrompts({ draft, readersFile: file, out, runs: 3 });
  assert.equal(prompts.length, 6);
  assert.ok(existsSync(join(out, "engineer-r3.prompt.md")));
  const verdict = (pass, doubt) => JSON.stringify({ grades: [{ id: "what_is_it", pass: true }, { id: "next_action", pass }], doubts: doubt ? [{ quote: "looks like an ad", class: "trust_breaking" }] : [] });
  const runs = { "engineer-r1": [false, true], "engineer-r2": [false, false], "engineer-r3": [true, false], "skimmer-r1": [true, false], "skimmer-r2": [true, false], "skimmer-r3": [true, false] };
  for (const [id, [pass, doubt]] of Object.entries(runs)) {
    writeFileSync(join(out, `${id}.answer.md`), "1. A thing.\n");
    writeFileSync(join(out, `${id}.verdict.json`), verdict(pass, doubt));
  }
  const { report } = grade(clearJargon(out));
  assert.match(report, /## engineer \(3 runs\)/);
  assert.match(report, /FAIL next_action \(2\/3\)/);
  assert.match(report, /note doubt \(trust_breaking, in 1\/3 runs, below half: noise\)/);
  assert.match(report, /## skimmer \(3 runs\)\n- PASS what_is_it \(3\/3\)/);
  assert.throws(() => writePrompts({ draft, readersFile: file, out: fresh(), runs: 0 }), /--runs/);
});

test("a voice persona sees the author's samples, is asked for any line the author would not write and is graded on it", () => {
  const dir = fresh();
  const rf = join(dir, "voice.readers.yaml");
  writeFileSync(rf, "audience:\n  product: acme\npersonas:\n  - id: friend\n    segment: reader\n    voice: true\n    background: Someone who knows how the author talks.\n  - id: other\n    segment: reader\n    background: b\nexpectations: []\n");
  const spec = readReadersFile(rf);
  assert.deepEqual(spec.expectations.map((e) => [e.id, e.applies_to]), [["sounds_like_author", ["friend"]], ["names_explained", undefined]]);
  const out = fresh();
  writePrompts({ draft, readersFile: rf, out, runs: 2 });
  const prompt = readFileSync(join(out, "friend-r1.prompt.md"), "utf8");
  assert.equal((prompt.match(/<sample>/g) ?? []).length, 3);
  assert.match(prompt, /Quote at most two lines, or none, that this person would not write/);
  assert.doesNotMatch(readFileSync(join(out, "other-r1.prompt.md"), "utf8"), /<sample>/);
  const manifest = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8"));
  assert.deepEqual(manifest.expectations[0].applies_to, ["friend-r1", "friend-r2"]);
});

test("the skim view shows images, charts and small tables, not a logo above the title", () => {
  const md = "![logo](logo.png)\n\n# Cheaper models\n\nSame work for less.\n\n## Results\n\nWe ran both on the same emails.\n\n![Cost per thousand emails: Gemma 0.42 USD, GPT 2.31 USD](cost.png)\n\n| model | cost |\n| --- | --- |\n| Gemma | 0.42 |\n| GPT | 2.31 |\n\nMore detail follows here.";
  const view = skimView(md);
  assert.ok(view.startsWith("# Cheaper models"));
  assert.match(view, /\[Image: Cost per thousand emails: Gemma 0\.42 USD, GPT 2\.31 USD\]/);
  assert.match(view, /\| Gemma \| 0\.42 \|/);
  assert.doesNotMatch(view, /More detail follows/);
  const long = `# T\n\n## S\n\nText.\n\n| a |\n| --- |\n${Array.from({ length: 9 }, (_, i) => `| ${i} |`).join("\n")}`;
  assert.match(skimView(long), /\[3 more rows\]/);
});

test("result: adds a skim expectation the skimmer must carry from a visual", () => {
  const dir = mkdtempSync(join(tmpdir(), "inkling-readers-"));
  const f = join(dir, "r.yaml");
  writeFileSync(f, readFileSync(file, "utf8") + "\nresult: Gemma does the same work at a fifth of the cost.\n");
  const spec = readReadersFile(f);
  const e = spec.expectations.find((x) => x.id === "skim_gets_result");
  assert.deepEqual(e.applies_to, ["skimmer"]);
  assert.equal(e.skim, true);
  assert.match(e.expect, /a fifth of the cost/);
  assert.match(e.expect, /chart, an image, a table/);
  assert.equal(readReadersFile(file).expectations.some((x) => x.id === "skim_gets_result"), false, "no result, no expectation");
});

test("engineering: true asks the engineer personas the engineering-voice question and grades it as core", () => {
  const dir = fresh();
  const rf = join(dir, "eng.readers.yaml");
  writeFileSync(rf, "audience:\n  product: acme\nengineering: true\npersonas:\n  - id: builder\n    segment: reader\n    engineer: true\n    background: A platform engineer.\n  - id: buyer\n    segment: reader\n    background: A product lead.\nexpectations: []\n");
  const spec = readReadersFile(rf);
  const eng = spec.expectations.find((e) => e.id === "engineering_voice");
  assert.ok(eng?.core);
  assert.deepEqual(eng.applies_to, ["builder"]);
  const out = fresh();
  writePrompts({ draft, readersFile: rf, out });
  assert.match(readFileSync(join(out, "builder.prompt.md"), "utf8"), /writing from their own work/);
  assert.doesNotMatch(readFileSync(join(out, "buyer.prompt.md"), "utf8"), /writing from their own work/);
});

test("engineering: true with no marked engineer asks every full reader, never a skimmer", () => {
  const dir = fresh();
  const rf = join(dir, "eng2.readers.yaml");
  writeFileSync(rf, "audience:\n  product: acme\nengineering: true\npersonas:\n  - id: a\n    segment: reader\n    background: An engineer.\n  - id: s\n    segment: reader\n    view: skim\n    background: A skimmer.\nexpectations: []\n");
  assert.deepEqual(readReadersFile(rf).expectations.find((e) => e.id === "engineering_voice").applies_to, ["a"]);
});

test("MDX: imports vanish and components render as figures, with their caption when they have one", () => {
  const out = asRendered('import { A } from "./a"\nexport const x = 1\n\nHello.\n\n<ImproverChart />\n\n<Chart caption="Cost per answer" />\n');
  assert.ok(!/import|export/.test(out));
  assert.match(out, /\[Figure: ImproverChart, no caption\]/);
  assert.match(out, /\[Image: Cost per answer\]/);
});

test("an expectation with ask: puts its question to the personas it applies to", () => {
  const dir = mkdtempSync(join(tmpdir(), "inkling-ask-"));
  const file = join(dir, "r.yaml");
  writeFileSync(file, "audience:\n  product: acme\npersonas:\n  - id: eng\n    segment: reader\n    background: An engineer.\n  - id: buyer\n    segment: reader\n    background: A buyer.\nexpectations:\n  - id: where_measured\n    segment: reader\n    applies_to: [eng]\n    ask: Where is the change measured, and why there?\n    expect: The reader says where and why.\n");
  const spec = readReadersFile(file);
  const eng = spec.personas.find((p) => p.id === "eng");
  const buyer = spec.personas.find((p) => p.id === "buyer");
  assert.ok(eng.extraQuestions.includes("Where is the change measured, and why there?"));
  assert.ok(!(buyer.extraQuestions ?? []).includes("Where is the change measured, and why there?"));
});

test("figures hand the reader screenshots to open with Read, and only those", () => {
  const dir = fresh();
  writeFileSync(join(dir, "shot.png"), "png");
  const spec = join(dir, "r.yaml");
  writeFileSync(spec, "audience:\n  product: acme\nfigures:\n  - file: shot.png\n    where: the experiment view\npersonas:\n  - id: a\n    segment: reader\n    background: b\nexpectations: []\n");
  const out = join(dir, "out");
  writePrompts({ draft, readersFile: spec, out });
  const prompt = readFileSync(join(out, "a.prompt.md"), "utf8");
  assert.match(prompt, /Open every one with the Read tool/);
  assert.ok(prompt.includes(`${join(dir, "shot.png")} (the experiment view)`));
  assert.match(prompt, /your only tool is Read/);
  assert.equal(JSON.parse(readFileSync(join(out, "manifest.json"), "utf8")).figures[0].file, join(dir, "shot.png"));
});

test("a figure file that does not exist is refused", () => {
  const dir = fresh();
  const spec = join(dir, "r.yaml");
  writeFileSync(spec, "audience:\n  product: acme\nfigures:\n  - file: missing.png\npersonas:\n  - id: a\n    segment: reader\n    background: b\nexpectations: []\n");
  assert.throws(() => readReadersFile(spec), /figure missing.png not found/);
});

test("a long draft gets holds_attention for every full reader; a short one does not", () => {
  const dir = fresh();
  const spec = join(dir, "r.yaml");
  writeFileSync(spec, "audience:\n  product: acme\npersonas:\n  - id: a\n    segment: reader\n    background: b\n  - id: s\n    segment: reader\n    view: skim\n    background: b\nexpectations: []\n");
  const long = join(dir, "long.md");
  writeFileSync(long, "# T\n\n" + "The agent reads the trace and changes the prompt. ".repeat(100));
  writePrompts({ draft: long, readersFile: spec, out: join(dir, "l") });
  const hold = JSON.parse(readFileSync(join(dir, "l", "manifest.json"), "utf8")).expectations.find((e) => e.id === "holds_attention");
  assert.deepEqual(hold.applies_to, ["a"]);
  writePrompts({ draft, readersFile: spec, out: join(dir, "s") });
  assert.ok(!JSON.parse(readFileSync(join(dir, "s", "manifest.json"), "utf8")).expectations.some((e) => e.id === "holds_attention"));
});

test("every full reader is asked about unpacking, and a miss is a note that never fails the run", () => {
  const dir = fresh();
  const spec = join(dir, "r.yaml");
  writeFileSync(spec, "audience:\n  product: acme\npersonas:\n  - id: a\n    segment: reader\n    background: b\n  - id: s\n    segment: reader\n    view: skim\n    background: b\nexpectations:\n  - id: what_is_it\n    segment: reader\n    core: true\n    expect: says what it is\n");
  const out = join(dir, "o");
  writePrompts({ draft, readersFile: spec, out });
  const manifest = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8"));
  assert.deepEqual(manifest.expectations.find((e) => e.id === "no_unpacking").applies_to, ["a"]);
  assert.match(readFileSync(join(out, "a.prompt.md"), "utf8"), /stop and unpack any sentence/);
  for (const id of ["a", "s"]) {
    writeFileSync(join(out, `${id}.answer.md`), "1. A VM per agent.");
    writeFileSync(join(out, `${id}.verdict.json`), JSON.stringify({ grades: [{ id: "what_is_it", pass: true }, ...(id === "a" ? [{ id: "no_unpacking", pass: false, evidence: "A PR only on a measured win" }] : [])], doubts: [] }));
  }
  const state = grade(clearJargon(out));
  assert.equal(state.failed, 0);
  assert.equal(state.coreFailed, 0);
  assert.match(state.report, /- note no_unpacking: advisory miss \("A PR only on a measured win"\)/);
  assert.match(state.report, /ALL PASS/);
});

test("unpacking: false drops the question and the note", () => {
  const dir = fresh();
  const spec = join(dir, "r.yaml");
  writeFileSync(spec, "audience:\n  product: acme\nunpacking: false\npersonas:\n  - id: a\n    segment: reader\n    background: b\nexpectations: []\n");
  const out = join(dir, "o");
  writePrompts({ draft, readersFile: spec, out });
  const manifest = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8"));
  assert.ok(!manifest.expectations.some((e) => e.id === "no_unpacking"));
  assert.ok(!manifest.questions.some((q) => /unpack/.test(q)));
});

test("page: proposal reads warm, asks for the total and grades can_name_total as core", () => {
  const dir = fresh();
  const spec = join(dir, "r.yaml");
  writeFileSync(spec, "audience:\n  product: acme\npage: proposal\nlanguage: pt-BR\npersonas:\n  - id: buyer\n    segment: reader\n    background: Head of sales at a company that builds voice agents.\nexpectations: []\n");
  const r = readReadersFile(spec);
  assert.ok(r.expectations.some((e) => e.id === "can_name_total" && e.core));
  assert.ok(r.questions.some((q) => /pay in total, per month or per year/.test(q)));
  const out = join(dir, "o");
  writePrompts({ draft, readersFile: spec, out });
  const prompt = readFileSync(join(out, "buyer.prompt.md"), "utf8");
  assert.match(prompt, /written for you and your company/);
  assert.match(prompt, /You already know who wrote this/);
  assert.match(prompt, /Answer in pt-BR\./);
  writeFileSync(join(out, "buyer.answer.md"), "1. Um teste de voz.");
  grade(clearJargon(out));
  const judge = readFileSync(join(out, "buyer.judge.prompt.md"), "utf8");
  assert.match(judge, /write each note in pt-BR/);
  assert.match(judge, /could not say what they would pay/);
});

test("page: proposal asks what the first heading offers and grades opening_reads_as_offer as core; offer_opening: false turns it off", () => {
  const dir = fresh();
  const on = join(dir, "on.yaml");
  writeFileSync(on, "audience:\n  product: acme\npage: proposal\npersonas:\n  - id: buyer\n    segment: reader\n    background: Head of sales.\nexpectations: []\n");
  const r = readReadersFile(on);
  const e = r.expectations.find((x) => x.id === "opening_reads_as_offer");
  assert.ok(e && e.core);
  assert.match(e.expect, /problem statement/);
  assert.ok(r.questions.some((q) => /first heading/.test(q)));
  const off = join(dir, "off.yaml");
  writeFileSync(off, "audience:\n  product: acme\npage: proposal\noffer_opening: false\npersonas:\n  - id: a\n    segment: reader\n    background: b\nexpectations: []\n");
  const r2 = readReadersFile(off);
  assert.ok(!r2.expectations.some((x) => x.id === "opening_reads_as_offer"));
  assert.ok(!r2.questions.some((q) => /first heading/.test(q)));
  const any = join(dir, "any.yaml");
  writeFileSync(any, "audience:\n  product: acme\noffer_opening: true\npersonas:\n  - id: a\n    segment: reader\n    background: b\nexpectations: []\n");
  assert.ok(readReadersFile(any).expectations.some((x) => x.id === "opening_reads_as_offer"));
  const plain = join(dir, "plain.yaml");
  writeFileSync(plain, "audience:\n  product: acme\npersonas:\n  - id: a\n    segment: reader\n    background: b\nexpectations: []\n");
  assert.ok(!readReadersFile(plain).expectations.some((x) => x.id === "opening_reads_as_offer"));
});

test("price: true adds can_name_total to any piece; price: false turns it off for a proposal", () => {
  const dir = fresh();
  const on = join(dir, "on.yaml");
  writeFileSync(on, "audience:\n  product: acme\nprice: true\npersonas:\n  - id: a\n    segment: reader\n    background: b\nexpectations: []\n");
  assert.ok(readReadersFile(on).expectations.some((e) => e.id === "can_name_total"));
  const off = join(dir, "off.yaml");
  writeFileSync(off, "audience:\n  product: acme\npage: proposal\nprice: false\npersonas:\n  - id: a\n    segment: reader\n    background: b\nexpectations: []\n");
  const r = readReadersFile(off);
  assert.ok(!r.expectations.some((e) => e.id === "can_name_total"));
  assert.ok(!r.questions.some((q) => /pay in total/.test(q)));
  const plain = join(dir, "plain.yaml");
  writeFileSync(plain, "audience:\n  product: acme\npersonas:\n  - id: a\n    segment: reader\n    background: b\nexpectations: []\n");
  assert.ok(!readReadersFile(plain).expectations.some((e) => e.id === "can_name_total"));
});

test("page: message reads warm, asks what the sender wants and drops names_explained unless names: true", () => {
  const dir = fresh();
  const spec = join(dir, "r.yaml");
  writeFileSync(spec, "page: message\npersonas:\n  - id: cofounder\n    background: Co-founder who was in the meeting.\nexpectations: []\n");
  const r = readReadersFile(spec);
  assert.ok(!r.expectations.some((e) => e.id === "names_explained"));
  const out = join(dir, "o");
  writePrompts({ draft, readersFile: spec, out });
  const prompt = readFileSync(join(out, "cofounder.prompt.md"), "utf8");
  assert.match(prompt, /You already know who wrote this/);
  assert.match(prompt, /Someone you work with sent you this/);
  assert.match(prompt, /What does the sender want from you/);
  const on = join(dir, "on.yaml");
  writeFileSync(on, "page: message\nnames: true\npersonas:\n  - id: a\n    background: b\nexpectations: []\n");
  assert.ok(readReadersFile(on).expectations.some((e) => e.id === "names_explained"));
});

test("page: message and page: talk ask whether a known term got explained and grade known_terms_left_alone", () => {
  const dir = fresh();
  for (const page of ["message", "talk"]) {
    const spec = join(dir, `${page}.yaml`);
    writeFileSync(spec, `page: ${page}\npersonas:\n  - id: dev\n    background: Developer in the audience.\nexpectations: []\n`);
    const r = readReadersFile(spec);
    assert.ok(r.expectations.some((e) => e.id === "known_terms_left_alone" && e.core), page);
    assert.ok(r.personas[0].extraQuestions.some((q) => /explain, define or translate/.test(q)), page);
    assert.ok(!r.expectations.some((e) => e.id === "names_explained"), page);
  }
  const off = join(dir, "off.yaml");
  writeFileSync(off, "page: talk\nknown_terms: false\npersonas:\n  - id: a\n    background: b\nexpectations: []\n");
  assert.ok(!readReadersFile(off).expectations.some((e) => e.id === "known_terms_left_alone"));
  const post = join(dir, "post.yaml");
  writeFileSync(post, "audience:\n  product: acme\npersonas:\n  - id: a\n    segment: reader\n    background: b\nexpectations: []\n");
  assert.ok(!readReadersFile(post).expectations.some((e) => e.id === "known_terms_left_alone"));
});
