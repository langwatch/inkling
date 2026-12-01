// `inkling check`: the lint step, deterministic rules, then the Jev judge on the same files.
import { readFileSync, statSync, readdirSync } from "node:fs";
import { join, extname } from "node:path";
import { lint } from "./engine.mjs";
import { MODES } from "./modes.mjs";
import { selectRules } from "../rules/index.mjs";
import { jevKey, judgeText, formatVerdict, KEY_HINT, NEAR } from "./judge.mjs";

const TEXT = new Set([".md", ".mdx", ".markdown", ".txt"]);

function expand(paths) {
  return paths.flatMap((p) => {
    if (p === "-") return [p];
    if (statSync(p).isDirectory())
      return expand(
        readdirSync(p)
          .filter((f) => !f.startsWith(".") && f !== "node_modules")
          .map((f) => join(p, f))
          .filter((f) => statSync(f).isDirectory() || TEXT.has(extname(f))),
      );
    return [p];
  });
}

function format(findings, { color }) {
  const c = (code, s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
  return findings
    .map((f) =>
      [
        `${c(1, `${f.file}:${f.line}:${f.col}`)}  ${f.severity === "warning" ? c(33, `warning ${f.rule}`) : c(31, f.rule)}`,
        f.excerpt ? `  > ${f.excerpt}` : null,
        f.owner ? `  owner-written: ${f.owner}` : null,
        `  why: ${f.message}`,
        `  fix: ${f.fix}`,
        `  from: ${f.source}`,
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n");
}

/** What a draft misses when the judge did not run. */
export function judgeNotRun(reason) {
  const bar = "=".repeat(72);
  return `${bar}\nJUDGE NOT RUN: ${reason}. This draft is not checked for meaning-level problems (invented scenes, unnamed sources, undefined subjects, context gaps, contrasts joined by \"and\", the construct and copy questions). Do not ship it until \`inkling judge\` passes.\n${bar}`;
}

/** Run the judge on every file the lint read, except legal. Returns { results, notRun }. */
function judgeAll(texts, { lintOnly, audience, context, lang, page }) {
  const todo = texts.filter((t) => t.mode !== "legal");
  if (!todo.length) return { results: [], notRun: null };
  if (lintOnly) return { results: [], notRun: "--lint-only was passed" };
  const key = jevKey();
  if (!key) return { results: [], notRun: `no Jev key found (to run it, ${KEY_HINT})` };
  const results = todo.map((t) => ({ file: t.file, ...judgeText({ raw: t.text, file: t.file, mode: t.mode, audience, context, lang, page, key }) }));
  const failed = results.filter((r) => r.error);
  const notRun = failed.length ? failed.map((r) => `${r.error} on ${r.file}`).join("; ") : null;
  return { results, notRun };
}

export function runCheck({ paths, mode, page, audience, context, terms, lang, house, only, skip, json, stdin, color, minutes, lintOnly = false }) {
  const rules = selectRules({ house, only, skip });
  const files = expand(paths.length ? paths : ["-"]);
  const all = [];
  const waived = [];
  const texts = [];
  for (const file of files) {
    const text = file === "-" ? stdin() : readFileSync(file, "utf8");
    const m = mode ?? (file.endsWith(".mdx") ? "docs" : "post");
    texts.push({ file, text, mode: m });
    const found = lint({ text, file, mode: m, page, rules, audience, minutes, terms, lang });
    all.push(...found);
    waived.push(...found.waived);
  }
  const lintFailed = all.some((f) => f.severity !== "warning");
  const { results, notRun } = judgeAll(texts, { lintOnly, audience, context, lang, page });
  const ran = results.filter((r) => r.verdict);
  const judgeFailed = ran.some((r) => !r.verdict.pass);
  if (json) {
    const judge = { ran: !notRun && ran.length > 0, reason: notRun ?? undefined, files: ran.map((r) => ({ file: r.file, pass: r.verdict.pass, fails: r.verdict.fails, advisory: r.verdict.advisory, scores: r.verdict.scores })) };
    process.stdout.write(JSON.stringify({ mode, audience, findings: all, waived, judge }, null, 1) + "\n");
    if (notRun) process.stderr.write(judgeNotRun(notRun) + "\n");
  } else {
    const head = `inkling check: ${files.length} file${files.length === 1 ? "" : "s"}, mode ${mode ?? "auto"} (${mode ? MODES[mode].label : ".mdx is docs, the rest post"})` +
      (audience ? `\naudience: ${audience}` : "");
    const out = notRun ? [judgeNotRun(notRun), "", head, ""] : [head, ""];
    if (all.length) out.push(format(all, { color }), "");
    const rulesHit = new Set(all.map((f) => f.rule)).size;
    const warnings = all.filter((f) => f.severity === "warning").length;
    const tail = warnings ? `, ${warnings} warning${warnings === 1 ? "" : "s"} (they don't fail the check; keep a warned line only with a reason)` : "";
    if (waived.length) {
      out.push(`waivers (${waived.length}): kept on purpose, each with its reason. They count only once \`inkling waivers <file>\` accepts the reason.`);
      for (const w of waived) out.push(`  ${w.file}:${w.line}:${w.col}  ${w.rule}: ${w.waived}`);
      out.push("");
    }
    out.push(all.length ? `lint: ${all.length} finding${all.length === 1 ? "" : "s"} from ${rulesHit} rule${rulesHit === 1 ? "" : "s"}${tail}.` : "lint: clean, no findings.");
    for (const r of ran) {
      const reran = r.near.length ? `; reran for ${r.near.length} score(s) within ${NEAR} of a threshold` : "";
      out.push("", `judge (Jev) on ${r.file}, mode ${texts.find((t) => t.file === r.file).mode}${reran}:`, formatVerdict(r.verdict).trimEnd());
    }
    if (notRun) out.push("", judgeNotRun(notRun));
    process.stdout.write(out.join("\n") + "\n");
  }
  if (lintFailed || judgeFailed) return 1;
  return notRun ? 3 : 0;
}
