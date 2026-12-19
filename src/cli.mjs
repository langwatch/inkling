import { readFileSync, mkdirSync } from "node:fs";
import { parseArgs } from "node:util";
import { runCheck } from "./check.mjs";
import { runJudge } from "./judge.mjs";
import { MODES, MODE_NAMES } from "./modes.mjs";
import { RULES, FAMILIES } from "../rules/index.mjs";
import { refuseIfPaid } from "./subscription.mjs";
import { writePrompts, grade, runWithClaude } from "./readers.mjs";
import { readerReport, reportProblems } from "./report.mjs";
import { writePreferPrompts, gradePrefer } from "./prefer.mjs";
import { writeTitles, gradeTitles, writeCalibration, finishCalibration, formatCalibration, UNCALIBRATED_EXIT, DEFAULT_METHOD } from "./owner-judge.mjs";
import { ClaudeCli } from "./subscription.mjs";
import { mkdtempSync, rmSync, readdirSync as listDir, writeFileSync as writeOut } from "node:fs";
import { homedir } from "node:os";
import { panelStart, panelRound, panelStatus, holdout, stopRun } from "./panel.mjs";
import { BUDGETS, BUDGET_NAMES, QUICK_MESSAGE_WORDS, describeBudgets, startPlan, recordTiming, timingsSummary, topicPaths, topicInit } from "./budget.mjs";
import { calibrate, evaluate, formatEval, readReference, uncalibrated } from "./calibrate.mjs";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { listen, listenWithClaude, defaultListenOut } from "./listen.mjs";
import { calibrateListen } from "./listen-calibrate.mjs";
import { measure, compare, report, spokenSentences } from "./voice.mjs";
import { parse } from "./markdown.mjs";
import { judgeWaivers, waiverItems, formatWaivers } from "./waivers.mjs";
import { predict, formatPrediction } from "./predict.mjs";
import { unseen, markSeen, formatWhatsnew, whatsnewNotice } from "./whatsnew.mjs";
import { docsCommand } from "./docs.mjs";
import { langwatchCommand, LANGWATCH_USAGE } from "./lw-cli.mjs";
import { logRegression } from "./lw-inkling.mjs";
import { directionsStart, directionsPick, directionsEvolve, directionsFinal, answerWithClaude } from "./directions.mjs";

const USAGE = `inkling: content writing framework for agents

  inkling docs [page]
      print a page of the docs that ship with Inkling; start with process/README, the steps every piece goes through;
      with no page, list them. Links in a page name other pages: docs/process/6-draft.md is process/6-draft

  inkling whatsnew
      what changed in how to drive Inkling since you last ran it (CHANGELOG.md); check, readers run and
      directions start print one line when there is something new

  inkling check <file|dir|->... --mode <mode> [--audience "<who reads>"] [--context "<who wrote it>"] [--json] [--house langwatch] [--lint-only]
      step 7: the lint (deterministic rules with file:line, rule, why and fix), then the Jev judge on the same files
      exit 0 only when both pass (warnings print and don't fail); exit 1 on a lint error or a judge flag;
      exit 3 when the lint is clean but the judge did not run (no Jev key, a judge error, or --lint-only): don't ship it
      --lint-only: skip the judge for a quick edit loop; it still exits 3, so run check without it before you ship
      --mode landing --page <ad|home|product|guide|job>: the kind of landing page (or page: in the front matter; ad by default)
      --mode post --page <article|experiment>: experiment allows "we gave three models" framing (article by default)
      --mode proposal: a priced proposal written for one named buyer who asked for it (no search query, no CTA or mock rules)
      --lang pt-BR: the text's language (or lang: in the front matter); word lists and verb checks follow it, English by default
      --terms "evals,traces": the words the audience uses and searches for (or terms: in the front matter); posts warn when one is missing or rare
      --mode script --minutes 3: a spoken script against its time budget (or minutes: in the front matter)
  inkling waivers <file>... --mode <mode> [--readers <reader test dir>] [--runs 2]
      a fresh Opus judge (Claude subscription) decides whether each waiver's reason is strong; with --readers, a reader must
      have quoted the line working too. Exit 1 when a waiver doesn't count. --cases <file.json> runs the calibration cases instead
  inkling predict <draft> --brief <brief.md> [--runs 2]
      the average detector: a fresh model writes the headline and claim from the brief alone; a draft close to it is flagged
  inkling judge <file|-> --mode <mode> --audience "<who reads>" [--context "<who wrote it, how big, channel>"] [--first-screen] [--json]
      --first-screen: judge the title, subtitle and first paragraph line by line with the copy checks (writer's side, concession, surprise)
      step 7, judge on its own (check already runs it): Jev; needs TYPESAFE_API_KEY, JEV_SLOP_API_KEY, LANGWATCH_GATEWAY_KEY or ~/.config/typesafe.key (JEV_BASE_URL, JEV_MODEL route via the gateway),
      prints NOT RUN and exits 3 without one
  inkling readers prompts <draft> <readers.yaml> --out <dir> [--runs N]
  inkling readers grade <dir>
      step 8, reader panel, subagent backend: one prompt per persona, your agent runs each as a fresh
      subagent and saves <dir>/<persona>.answer.md; grade writes judge prompts the same way
  inkling readers run <draft> <readers.yaml> --out <dir> [--runs N] [--reader opus] [--judge opus]
      --runs N reads each persona N times; a fail counts only in at least half the runs (2 or 3 for a decision)
      step 8, claude -p backend on the subscription, isolated config, tools off
  inkling readers listen <script> [--readers <yaml>] [--out <dir>] [--backend claude] [--notes 2]
      a spoken script heard once by busy viewers: 30 s chunks, three probes after each, examples and
      parts recalled at the end; fails on a skip, a lost viewer or an unexplained example
  inkling readers listen --calibrate [--out <dir>] [--reader opus]
      rerun calibration/listen.json: each target must hold in 2 of 3 runs
  inkling readers report <run...> [--out <file>] [--backend claude] [--reader opus]
      what each reader said, retold version by version for the writer; takes run directories or a
      panel run; the subagent backend writes reader-report.prompt.md for a fresh subagent to answer
  inkling readers panel start <draft> [<readers.yaml>] --out <run> [--topic <topic>]
  inkling readers panel round <run> [--draft <file>] [--force]
  inkling readers panel status|stop <run>
  inkling readers holdout <run> [--draft <file>] [--force]
      the default reader loop: a panel that stays across rounds, old and new shown as A/B,
      edits shrinking from sections to paragraphs to lines, then one clean-eyes holdout
  inkling voice <file|-> [--json]
      a spoken script against the talking-voice profile (docs/voice/profile.md): sentence length and
      spread, contractions, written-only words, I/we/you, questions, then versus next, one name per thing
  inkling directions start <brief> <readers.yaml> --out <run> [--count N] [--fixed headline] [--backend claude]
  inkling directions start <brief> <readers.yaml> --out <run> --restart --because "<what failed>"
  inkling directions pick <run> [--force] [--backend claude]
  inkling directions evolve <run> [--keep d1,d3] [--backend claude]
  inkling directions final <run> [--backend claude]
      step 5, directions before drafts: one fresh writer per lens writes a first screen, readers pick,
      the best one or two grow into full drafts, readers pick the one that goes to the panel; the
      budget sets how many (quick 1, standard 3, deep 5); --restart after fundamental feedback
  inkling plan --budget <quick|standard|deep> --mode <mode> [--out <run>] [--topic <topic>]
      pick a time budget up front; quick needs a calibrated mode, or message mode for a reply under about 80 words
  inkling timings [<run dirs>...]        real minutes per layer against the estimates
  inkling calibrate <mode>               score the lints on modes/<mode>/reference.jsonl
${LANGWATCH_USAGE}
  inkling eval <labelled.jsonl> [--mode <mode>]
                                       recall and false positives per rule on labelled lines
  inkling topic init <topic> --from <readers.yaml>
      personas, expectations and lessons that carry over to the next piece on a topic
  inkling prefer prompts <comparisons.yaml> --out <dir>
  inkling prefer grade <dir>
      preference judge, advisory: two lines for one brief, judged in both orders
  inkling titles prompts <lines.txt> --product <laze|langwatch|path> [--segments a,b] [--brief <brief.md>] [--kind title] [--moment <where>] [--method fewshot|nearest] --out <dir> [--backend claude]
  inkling titles grade <dir>
      the owner judge: approve or reject each line the way the person who signs off copy would, from his verdicts
      (calibration/owner-lines.jsonl): fewshot shows all of them, nearest only his closest ones. Until the
      judge is calibrated nothing passes: exit 5, marked unverified
  inkling titles calibrate --out <dir> [--method fewshot|nearest] [--split heldout|train] [--backend claude]
      score the owner judge on the held-out verdicts; it counts only at 15+ held-out, 80% agreement and at most
      20% of his rejected lines approved. Any change to its prompt, retrieval or training verdicts needs a new
      calibration. --split train is leave-one-out on the training verdicts, for tuning; it never calibrates
  inkling rules [--mode <mode>]          list rules by family
  inkling modes                          list modes

modes: ${MODE_NAMES.join(", ")}. The audience is free text: who reads, from where, knowing what, deciding what.
Reader tests and the preference judge run on a Claude subscription only and refuse to start when a paid
API key or base URL is set. Jev is the only paid call.
`;

function stdin() {
  return readFileSync(0, "utf8");
}

const list = (v) => (v ? String(v).split(",").map((s) => s.trim()).filter(Boolean) : undefined);

export function main(argv) {
  const [command, ...rest] = argv;
  if (!command || command === "help" || command === "--help" || command === "-h") {
    process.stdout.write(USAGE);
    return 0;
  }
  if (rest.includes("--help") || rest.includes("-h")) {
    const lines = USAGE.split("\n").filter((l) => l.trim().startsWith(`inkling ${command}`));
    process.stdout.write(lines.length ? `${lines.join("\n")}\n\nAll commands: inkling --help\n` : USAGE);
    return 0;
  }
  let parsed;
  try {
    parsed = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      mode: { type: "string" },
      page: { type: "string" },
      audience: { type: "string" },
      terms: { type: "string" },
      lang: { type: "string" },
      context: { type: "string" },
      json: { type: "boolean" },
      "lint-only": { type: "boolean" },
      house: { type: "string", multiple: true },
      only: { type: "string" },
      skip: { type: "string" },
      out: { type: "string" },
      reader: { type: "string" },
      judge: { type: "string" },
      color: { type: "boolean" },
      budget: { type: "string" },
      topic: { type: "string" },
      "topics-dir": { type: "string" },
      draft: { type: "string" },
      from: { type: "string" },
      force: { type: "boolean" },
      run: { type: "string" },
      minutes: { type: "string" },
      runs: { type: "string" },
      "first-screen": { type: "boolean" },
      readers: { type: "string" },
      backend: { type: "string" },
      calibrate: { type: "boolean" },
      notes: { type: "string" },
      count: { type: "string" },
      restart: { type: "boolean" },
      because: { type: "string" },
      keep: { type: "string" },
      fixed: { type: "string" },
      cases: { type: "string" },
      brief: { type: "string" },
      root: { type: "string" },
      stamp: { type: "string" },
      all: { type: "boolean" },
      product: { type: "string" },
      segments: { type: "string" },
      kind: { type: "string" },
      method: { type: "string" },
      split: { type: "string" },
      moment: { type: "string" },
    },
  });
  } catch (err) {
    process.stderr.write(`inkling ${command}: ${err.message}\nUsage: inkling ${command} --help\n`);
    return 2;
  }
  const { values, positionals } = parsed;
  if (values.mode && !MODES[values.mode]) {
    process.stderr.write(`inkling: unknown mode ${values.mode}; one of ${MODE_NAMES.join(", ")}\n`);
    return 2;
  }
  const entry = command === "check" || (command === "readers" && positionals[0] === "run") || (command === "directions" && positionals[0] === "start");
  if (entry) process.stderr.write(whatsnewNotice());
  switch (command) {
    case "docs":
      return docsCommand(positionals);
    case "whatsnew": {
      const fresh = unseen();
      process.stdout.write(formatWhatsnew(fresh));
      markSeen();
      return 0;
    }
    case "check":
      return timed(values.run, "check", () => runCheck({
        paths: positionals,
        mode: values.mode,
        page: values.page,
        audience: values.audience,
        context: values.context,
        terms: values.terms,
        lang: values.lang,
        minutes: values.minutes ? Number(values.minutes) : undefined,
        house: values.house ?? [],
        only: list(values.only),
        skip: list(values.skip),
        json: values.json,
        stdin,
        color: values.color ?? (process.stdout.isTTY && !process.env.NO_COLOR),
        lintOnly: values["lint-only"],
      }));
    case "waivers":
      return waiversCommand(positionals, values);
    case "predict":
      return predictCommand(positionals, values);
    case "judge":
      if (!positionals[0]) return usage("inkling judge needs a file or -");
      return timed(values.run, "judge", () => runJudge({ file: positionals[0], mode: values.mode ?? "post", audience: values.audience, context: values.context, json: values.json, stdin, firstScreen: values["first-screen"], lang: values.lang, page: values.page }));
    case "voice": {
      if (!positionals[0]) return usage("inkling voice needs a file or -");
      const text = positionals[0] === "-" ? stdin() : readFileSync(positionals[0], "utf8");
      const m = measure(spokenSentences(parse(text)));
      process.stdout.write(values.json ? JSON.stringify({ measures: m, compare: compare(m) }, null, 2) + "\n" : report(m) + "\n");
      return 0;
    }
    case "plan":
      return plan(values);
    case "timings":
      process.stdout.write(timingsSummary(positionals.length ? positionals : ["runs"]).text + "\n");
      return 0;
    case "calibrate": {
      if (!positionals[0]) return usage("inkling calibrate <mode>");
      const r = calibrate({ mode: positionals[0] });
      process.stdout.write(`calibrate ${positionals[0]}: ` + formatEval(r));
      return r.pass ? 0 : 1;
    }
    case "eval": {
      if (!positionals[0]) return usage("inkling eval <labelled.jsonl> [--mode <mode>]");
      const items = readReference(positionals[0]);
      const r = evaluate({ items, mode: values.mode ?? "post", house: values.house ?? [] });
      process.stdout.write(formatEval(r));
      return logRegression({ items, mode: values.mode ?? "post", house: values.house ?? [], file: positionals[0] }).then(() => 0);
    }
    case "langwatch":
      return langwatchCommand(positionals, values);
    case "topic": {
      const [sub, topic] = positionals;
      if (sub !== "init" || !topic) return usage("inkling topic init <topic> --from <readers.yaml>");
      const p = topicInit({ topic, topicsDir: values["topics-dir"] ?? "topics", from: values.from });
      process.stdout.write(`topic ${topic}: ${p.readers}${existsSync(p.readers) ? "" : " (missing: pass --from)"}, ${p.lessons}\n`);
      return 0;
    }
    case "readers":
      return readers(positionals, values);
    case "directions":
      return directionsCommand(positionals, values);
    case "prefer":
      return prefer(positionals, values);
    case "titles":
      return titles(positionals, values);
    case "rules": {
      for (const [family, rules] of Object.entries(FAMILIES)) {
        const shown = rules.filter((r) => !values.mode || !r.modes || r.modes.includes(values.mode));
        if (!shown.length) continue;
        process.stdout.write(`${family} (${shown.length})\n`);
        for (const r of shown) process.stdout.write(`  ${family}/${r.id}${r.modes ? `  [${r.modes.join(", ")}]` : ""}${r.house ? `  (--house ${r.house})` : ""}\n    ${r.message}\n`);
      }
      process.stdout.write(`\n${RULES.length} rules in ${Object.keys(FAMILIES).length} families\n`);
      return 0;
    }
    case "modes":
      for (const [name, m] of Object.entries(MODES)) {
        process.stdout.write(`${name.padEnd(9)} ${m.label}\n`);
        for (const [kind, p] of Object.entries(m.pages ?? {})) process.stdout.write(`  --page ${kind.padEnd(8)} ${p.label}${kind === m.defaultPage ? " (default)" : ""}\n`);
      }
      return 0;
    default:
      return usage(`unknown command ${command}`);
  }
}

/** Run a step and, with --run <dir>, append its elapsed time to <dir>/timings.jsonl. */
function timed(run, layer, fn) {
  const t = performance.now();
  const code = fn();
  if (run) recordTiming({ out: run, layer, ms: performance.now() - t });
  return code;
}

function plan(values) {
  const budget = values.budget;
  if (!budget || !BUDGETS[budget]) return usage(`inkling plan --budget <${BUDGET_NAMES.join("|")}> --mode <mode>`);
  if (!values.mode) return usage("inkling plan needs --mode: quick is allowed only for a calibrated mode");
  process.stdout.write(`budgets (estimates are initial; inkling timings shows real runs):\n${describeBudgets(budget)}\n\n`);
  const why = budget === "quick" && values.mode !== "message" ? uncalibrated(values.mode) : null;
  if (why) {
    process.stderr.write(`inkling: quick needs a calibrated mode, and ${why}. Quick trusts the lints and Jev alone, which is safe only after they passed on the mode's reference set. Pick standard, or calibrate the mode first (modes/<mode>/README.md).\n`);
    return 2;
  }
  const topicsDir = values["topics-dir"] ?? "topics";
  if (values.topic) {
    const p = topicPaths({ topic: values.topic, topicsDir });
    if (existsSync(p.readers)) process.stdout.write(`topic ${values.topic}: readers from ${p.readers}\n`);
    else process.stdout.write(`topic ${values.topic} is new: inkling topic init ${values.topic} --from <readers.yaml> keeps the readers for next time\n`);
    if (existsSync(p.lessons)) process.stdout.write(`lessons so far (${p.lessons}):\n${readFileSync(p.lessons, "utf8")}\n`);
  }
  if (values.out) {
    const p = startPlan({ out: values.out, budget, mode: values.mode, topic: values.topic ?? null, topicsDir });
    process.stdout.write(`plan saved in ${values.out}/plan.json; stop by ${new Date(p.deadline).toLocaleTimeString()}. Pass --run ${values.out} to check and judge so their time is recorded.\n`);
  }
  const b = BUDGETS[budget];
  if (budget === "quick" && values.mode === "message") {
    process.stdout.write(`steps: one draft under about ${QUICK_MESSAGE_WORDS} words -> check (lints) -> judge (Jev) -> one reader run (inkling readers panel start), no A/B rounds. A longer message takes standard.\n`);
    return 0;
  }
  process.stdout.write(`steps: ${b.steps.join(" -> ")}\nwhen the time runs out: stop at the best version so far and list what is still open (inkling readers panel stop <run>).\n`);
  return 0;
}

function panel([sub, ...pos], values) {
  try {
    if (sub === "start") {
      const [draft, file] = pos;
      const readersFile = file ?? (values.topic ? topicPaths({ topic: values.topic, topicsDir: values["topics-dir"] ?? "topics" }).readers : null);
      if (!draft || !readersFile || !values.out) return usage("inkling readers panel start <draft> [<readers.yaml>] --out <run> [--topic <topic>]");
      const { prompts: personaPrompts, jargon, next } = panelStart({ draft, readersFile, out: values.out });
      const prompts = [...personaPrompts, ...jargon];
      process.stdout.write(pendingMessage(prompts, "reader prompts", "<persona>.answer.md").replace("Then run grade again.", `Then run inkling readers grade ${values.out}/round-1. Next edit may change whole ${next}.`));
      return 0;
    }
    if (sub === "round") {
      if (!pos[0]) return usage("inkling readers panel round <run> [--draft <file>] [--force]");
      const r = panelRound({ out: pos[0], draft: values.draft, force: values.force });
      if (r.refused) {
        process.stderr.write(`inkling: ${r.refused}\n`);
        return 1;
      }
      if (r.restart) {
        process.stdout.write(`${r.restart} Pass --force to edit this draft anyway.\n`);
        return 4;
      }
      if (r.stopped) {
        process.stdout.write(r.stopped.text + "\n");
        return 0;
      }
      if (r.warning) process.stdout.write(`warning (--force): ${r.warning}\n`);
      process.stdout.write(`round edit size ${r.allowed}: ${r.size.headings} headings, ${r.size.paragraphs} paragraphs, ${r.size.sentences} sentences changed.\n`);
      process.stdout.write(pendingMessage([...r.prompts, ...(r.jargon ?? [])], "A/B reader prompts", "<persona>.answer.md").replace("Then run grade again.", `Then run inkling readers grade on that round directory. Next edit may change ${r.nextAllowed}.`));
      return 0;
    }
    if (sub === "status") {
      if (!pos[0]) return usage("inkling readers panel status <run>");
      process.stdout.write(panelStatus(pos[0]) + "\n");
      return 0;
    }
    if (sub === "stop") {
      if (!pos[0]) return usage("inkling readers panel stop <run>");
      process.stdout.write(stopRun({ out: pos[0], why: "stopped by the writer" }).text + "\n");
      return 0;
    }
  } catch (e) {
    process.stderr.write(`inkling: ${e.message}\n`);
    return 1;
  }
  return usage("inkling readers panel start|round|status|stop");
}

function usage(msg) {
  process.stderr.write(`inkling: ${msg}\n\n${USAGE}`);
  return 2;
}

function pendingMessage(pending, what, save) {
  return (
    `${pending.length} ${what} waiting. Run each prompt file as its own fresh subagent (no fork, no tools needed) and save its whole reply next to it as ${save}:\n` +
    pending.map((p) => `  ${p}`).join("\n") +
    "\nThen run grade again.\n"
  );
}

/**
 * Directions: each step writes prompts for fresh subagents (or answers them with claude -p under
 * --backend claude), and running the same step again moves on once the answers are in.
 */
async function waiversCommand(files, values) {
  refuseIfPaid();
  const runs = Number(values.runs ?? 1);
  if (values.cases) {
    const cases = JSON.parse(readFileSync(values.cases, "utf8"));
    const byId = new Map(RULES.map((r) => [r.id, r]));
    const items = cases.map((c, i) => ({ file: values.cases, lineNo: i + 1, rule: typeof c.rule === "string" ? byId.get(c.rule) ?? RULES.find((r) => r.id.endsWith(`/${c.rule}`)) : c.rule, line: c.line, reason: c.reason, quotes: null, expect: c.expect }));
    const missing = items.find((it) => !it.rule);
    if (missing) return usage(`case ${missing.lineNo}: unknown rule`);
    const results = await judgeWaivers({ items, runs, judge: values.judge ?? "opus" });
    let agree = 0;
    for (const r of results) {
      const ok = (r.expect === "accept") === r.accepted;
      agree += ok;
      process.stdout.write(`${ok ? "agree" : "DISAGREE"}  expect ${r.expect}, judge ${r.accepts}/${runs} accept  ${r.rule.id}: ${r.line}\n    reason: ${r.reason}\n    judge: ${r.verdicts[0].why}\n`);
    }
    process.stdout.write(`\n${agree} of ${results.length} cases agree.\n`);
    return agree === results.length ? 0 : 1;
  }
  if (!files.length) return usage("inkling waivers needs a file");
  const items = waiverItems({ files, mode: values.mode, lang: values.lang, house: values.house ?? [], readers: values.readers ?? null });
  const results = items.length ? await judgeWaivers({ items, runs, judge: values.judge ?? "opus" }) : [];
  process.stdout.write(formatWaivers(results, { readers: values.readers }));
  return results.every((r) => r.counts) ? 0 : 1;
}

async function predictCommand([draft], values) {
  refuseIfPaid();
  if (!draft || !values.brief) return usage("inkling predict needs a draft and --brief <file>");
  const result = await predict({ draft: readFileSync(draft, "utf8"), brief: readFileSync(values.brief, "utf8"), runs: Number(values.runs ?? 1), model: values.judge ?? "opus" });
  process.stdout.write(formatPrediction(result));
  return 0;
}

async function directionsCommand([sub, ...pos], values) {
  const refused = refuseIfPaid(`directions ${sub ?? ""}`.trim());
  if (refused) {
    process.stderr.write(refused + "\n");
    return 2;
  }
  const claude = values.backend === "claude";
  const say = (t) => process.stdout.write(t.endsWith("\n") ? t : t + "\n");
  const step = async (run, again) => {
    let r = run();
    while (r.pending && claude) {
      await answerWithClaude({ prompts: r.pending, model: values.reader ?? "opus" });
      r = again();
    }
    return r;
  };
  const waiting = (r, next) => say(pendingMessage(r.pending, r.stage === "writers" ? "writer prompts" : "reader prompts", "<name>.answer.md").replace("Then run grade again.", `Then run ${next}.`));
  if (sub === "start") {
    const [brief, readersFile] = pos;
    if (!brief || !readersFile || !values.out) return usage('inkling directions start <brief> <readers.yaml> --out <run> [--count N] [--restart --because "<what failed>"]');
    if (values.restart && !values.because) return usage('--restart needs --because "<what failed, in one sentence>"');
    const r = directionsStart({ brief, readersFile, out: values.out, count: values.count ? Number(values.count) : undefined, because: values.restart ? values.because : null, fixed: list(values.fixed) ?? [] });
    say(`directions round ${r.round}: ${r.prompts.length} writers, one lens each.`);
    if (!claude) return waiting({ pending: r.prompts, stage: "writers" }, `inkling directions pick ${values.out}`), 3;
    return directionsCommand(["pick", values.out], values);
  }
  const out = pos[0];
  if (!out) return usage("inkling directions start|pick|evolve|final <run>");
  if (sub === "pick") {
    const r = await step(() => directionsPick({ out, force: values.force }), () => directionsPick({ out, force: values.force }));
    for (const w of r.warnings ?? []) say(`note: ${w.a} and ${w.b} share the image idea (${w.overlap} overlap); readers will see one picture twice`);
    if (r.pending) return waiting(r, `inkling directions pick ${out}`), 3;
    if (r.close) {
      say(r.close.map((c) => `too close: ${c.a} and ${c.b} share the ${c.field} (${c.overlap} overlap)`).join("\n"));
      say(`Two directions with one idea are one direction. Delete the answer of one in each pair and run its writer again as a fresh subagent, or pass --force to keep them. Then run inkling directions pick ${out}.`);
      return 1;
    }
    say(`board: ${r.board}`);
    say(r.ranked.map((d) => `  ${d.id} (${d.lens}) ${d.points} points: ${d.headline}`).join("\n"));
    say(`evolve: ${r.keep.join(", ")}${r.clear ? " (a clear first pick)" : ""}. If a person is directing, show them the board now; they may pick other directions with --keep. Then run inkling directions evolve ${out}${claude ? " --backend claude" : ""}.`);
    return 0;
  }
  if (sub === "evolve") {
    const r = directionsEvolve({ out, keep: list(values.keep) });
    if (!claude) return waiting({ pending: r.prompts, stage: "writers" }, `inkling directions final ${out}`), 3;
    await answerWithClaude({ prompts: r.prompts, model: values.reader ?? "opus" });
    return directionsCommand(["final", out], values);
  }
  if (sub === "final") {
    const r = await step(() => directionsFinal({ out }), () => directionsFinal({ out }));
    if (r.pending) return waiting(r, `inkling directions final ${out}`), 3;
    say(`winner: ${r.winner}${r.votes ? ` (${Object.entries(r.votes).map(([k, v]) => `${k} ${v}`).join(", ")})` : ""} -> ${r.file}`);
    if (r.skips?.length) say(`readers would still skip: ${r.skips.join("; ")}`);
    say(`Next: inkling check ${r.file} --mode <mode>, then inkling readers panel start ${r.file} <readers.yaml> --out ${out}.`);
    return 0;
  }
  return usage("inkling directions start|pick|evolve|final");
}

async function listenCommand([script], values) {
  const notesKept = values.notes ? Number(values.notes) : undefined;
  const log = (f) => process.stderr.write(`listen: ${f}\n`);
  try {
    if (values.calibrate) {
      const out = values.out ?? join("runs", `listen-calibration-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}`);
      const r = await calibrateListen({ out, reader: values.reader, judge: values.judge, notesKept, readersFile: values.readers, log });
      process.stdout.write(r.report);
      return r.all ? 0 : 1;
    }
    if (!script) return usage("inkling readers listen <script> [--readers <yaml>] [--out <dir>] [--backend claude] [--reader opus] [--notes 2] | --calibrate");
    const resume = existsSync(join(script, "listen.json"));
    const out = values.out ?? (resume ? script : defaultListenOut(script));
    const args = { script: resume ? null : script, readersFile: values.readers, out, notesKept };
    const state = values.backend === "claude" ? await listenWithClaude({ ...args, reader: values.reader, judge: values.judge, log }) : listen(args);
    if (state.pending) {
      process.stdout.write(
        `${state.pending.length} listen prompts waiting. Run each as its own fresh subagent (no fork, no tools) and save its whole reply next to it: ` +
          `<name>.answer.md for a chunk or final prompt, <persona>.verdict.json for a judge prompt:\n` +
          state.pending.map((p) => `  ${p}`).join("\n") +
          `\nThen run inkling readers listen ${out} again.\n`,
      );
      return 3;
    }
    process.stdout.write(state.report);
    return state.failed ? 1 : 0;
  } catch (e) {
    process.stderr.write(`inkling: ${e.message}\n`);
    return 1;
  }
}

function readers([sub, ...pos], values) {
  const refused = refuseIfPaid(`readers ${sub ?? ""}`.trim());
  if (refused) {
    process.stderr.write(refused + "\n");
    return 2;
  }
  if (sub === "prompts" || sub === "run") {
    const [draft, file] = pos;
    if (!draft || !file || !values.out) return usage(`inkling readers ${sub} <draft> <readers.yaml> --out <dir>`);
    const written = writePrompts({ draft, readersFile: file, out: values.out, runs: values.runs ? Number(values.runs) : 1 });
    const { textChecks } = written;
    const prompts = [...written.prompts, ...written.jargon];
    for (const c of textChecks) process.stdout.write(`${c.pass ? "PASS" : "FAIL"} ${c.id} (text check)${c.evidence ? `: ${c.evidence}` : ""}\n`);
    if (sub === "prompts") {
      process.stdout.write(pendingMessage(prompts, "reader prompts", "<persona>.answer.md"));
      return 0;
    }
    const state = runWithClaude({ out: values.out, reader: values.reader, judge: values.judge });
    process.stdout.write(state.report ?? "");
    return state.failed ? 1 : 0;
  }
  if (sub === "listen") return listenCommand(pos, values);
  if (sub === "panel") return panel(pos, values);
  if (sub === "holdout") {
    if (!pos[0]) return usage("inkling readers holdout <run> [--draft <file>]");
    try {
      const held = holdout({ out: pos[0], draft: values.draft, force: values.force });
      const { dir } = held;
      const prompts = [...held.prompts, ...held.jargon];
      process.stdout.write(pendingMessage(prompts, "clean-eyes prompts (fresh subagents, used once)", "<persona>.answer.md").replace("Then run grade again.", `Then run inkling readers grade ${dir}. If core passes, stop. Otherwise make one small adjustment and stop.`));
      return 0;
    } catch (e) {
      process.stderr.write(`inkling: ${e.message}\n`);
      return 1;
    }
  }
  if (sub === "report") {
    if (!pos.length) return usage("inkling readers report <run...> [--out <file>] [--backend claude]");
    try {
      const r = readerReport({ paths: pos, out: values.out, run: values.backend === "claude", model: values.reader });
      if (r.pending.length) {
        process.stdout.write(pendingMessage(r.pending, "report prompt", r.target).replace("Then run grade again.", `The report is that reply: ${r.target}`));
        return 3;
      }
      const text = r.report ?? readFileSync(r.target, "utf8");
      process.stdout.write(text);
      const problems = r.problems ?? reportProblems(text);
      for (const p of problems) process.stderr.write(`inkling: report check: ${p}\n`);
      return problems.length ? 1 : 0;
    } catch (e) {
      process.stderr.write(`inkling: ${e.message}\n`);
      return 1;
    }
  }
  if (sub === "grade") {
    if (!pos[0]) return usage("inkling readers grade <dir>");
    const state = grade(pos[0]);
    if (state.pending) {
      process.stdout.write(pendingMessage(state.pending, state.stage === "answers" ? "reader prompts" : "judge prompts", state.stage === "answers" ? "<persona>.answer.md" : "<persona>.verdict.json"));
      return 3;
    }
    process.stdout.write(state.report);
    return state.failed ? 1 : 0;
  }
  return usage("inkling readers prompts|grade|run|report|listen|panel|holdout");
}

function prefer([sub, ...pos], values) {
  const refused = refuseIfPaid(`prefer ${sub ?? ""}`.trim());
  if (refused) {
    process.stderr.write(refused + "\n");
    return 2;
  }
  if (sub === "prompts") {
    if (!pos[0] || !values.out) return usage("inkling prefer prompts <comparisons.yaml> --out <dir>");
    const prompts = writePreferPrompts({ file: pos[0], out: values.out });
    process.stdout.write(pendingMessage(prompts, "judge prompts", "<id>.<ab|ba>.verdict.json"));
    return 0;
  }
  if (sub === "grade") {
    if (!pos[0]) return usage("inkling prefer grade <dir>");
    const state = gradePrefer(pos[0]);
    if (state.pending) {
      process.stdout.write(pendingMessage(state.pending, "judge prompts", "<id>.<ab|ba>.verdict.json"));
      return 3;
    }
    process.stdout.write(state.report);
    return 0;
  }
  return usage("inkling prefer prompts|grade");
}

/** Answer every unanswered prompt in a directory with claude -p on the subscription, four at a time; verdicts go beside them. */
async function answerDir(dir, model = "opus") {
  const base = join(homedir(), ".cache", "inkling");
  mkdirSyncSafe(base);
  const workdir = mkdtempSync(join(base, "titles-"));
  try {
    const cli = new ClaudeCli({ model, workdir });
    const todo = listDir(dir).filter((x) => x.endsWith(".prompt.md")).map((f) => [join(dir, f), join(dir, f.replace(/\.prompt\.md$/, ".verdict.json"))]).filter(([, v]) => !existsSync(v));
    const next = async () => {
      for (let job = todo.shift(); job; job = todo.shift()) writeOut(job[1], (await cli.askAsync("You predict a founder's verdict on copy. Reply with JSON only.", readFileSync(job[0], "utf8"))) + "\n");
    };
    await Promise.all(Array.from({ length: 4 }, next));
  } finally {
    rmSync(workdir, { recursive: true, force: true });
  }
}

function mkdirSyncSafe(d) {
  if (!existsSync(d)) mkdirSync(d, { recursive: true });
}

async function titles([sub, ...pos], values) {
  const refused = refuseIfPaid(`titles ${sub ?? ""}`.trim());
  if (refused) {
    process.stderr.write(refused + "\n");
    return 2;
  }
  const claude = values.backend === "claude";
  const say = (s) => process.stdout.write(s);
  const method = values.method ?? DEFAULT_METHOD;
  if (sub === "calibrate") {
    if (!values.out) return usage("inkling titles calibrate --out <dir> [--method fewshot|nearest] [--split heldout|train] [--backend claude]");
    if (!existsSync(join(values.out, "manifest.json"))) writeCalibration({ out: values.out, method, split: values.split ?? "heldout" });
    if (claude) await answerDir(values.out, values.judge ?? "opus");
    const r = finishCalibration({ dir: values.out });
    if (r.pending) return say(pendingMessage(r.pending, "owner judge prompts", "<id>.verdict.json").replace("Then run grade again.", `Then run inkling titles calibrate --out ${values.out} again.`)), 3;
    say(formatCalibration(r));
    return r.split === "train" ? 0 : r.pass ? 0 : UNCALIBRATED_EXIT;
  }
  if (sub === "prompts") {
    if (!pos[0] || !values.out || !values.product) return usage("inkling titles prompts <lines.txt> --product <name|path> [--segments a,b] [--brief <brief.md>] --out <dir>");
    const brief = values.brief ? readFileSync(values.brief, "utf8").trim().slice(0, 2000) : "";
    const prompts = writeTitles({ file: pos[0], out: values.out, product: values.product, segments: list(values.segments), brief, moment: values.moment, kind: values.kind ?? "title", method });
    if (!claude) return say(pendingMessage(prompts, "owner judge prompts", "line-<n>.verdict.json").replace("Then run grade again.", `Then run inkling titles grade ${values.out}.`)), 3;
    await answerDir(values.out, values.judge ?? "opus");
    sub = "grade";
    pos = [values.out];
  }
  if (sub === "grade") {
    if (!pos[0]) return usage("inkling titles grade <dir>");
    const r = gradeTitles({ dir: pos[0] });
    if (r.pending) return say(pendingMessage(r.pending, "owner judge prompts", "line-<n>.verdict.json")), 3;
    say(r.report);
    return r.exit;
  }
  return usage("inkling titles prompts|grade|calibrate");
}
