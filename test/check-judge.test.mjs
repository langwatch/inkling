// `inkling check` runs the Jev judge after the lint. A fake python3 on PATH stands in for jev_slop_v2.py,
// so these tests never call Jev; the proxy test points the real script at a local proxy that refuses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const bin = new URL("../bin/inkling.mjs", import.meta.url).pathname;
const jevSlop = new URL("../judges/jev/jev_slop.py", import.meta.url).pathname;
const fresh = () => mkdtempSync(join(tmpdir(), "inkling-check-judge-"));
const keyless = () => ({ HOME: fresh(), TYPESAFE_API_KEY: "", JEV_SLOP_API_KEY: "", JEV_API_KEY: "", LANGWATCH_GATEWAY_KEY: "" });
const run = (args, input, env) => spawnSync(process.execPath, [bin, ...args], { input, encoding: "utf8", env: { ...process.env, ...keyless(), ...env } });

/** A directory holding a python3 that prints `report` as the Jev JSON and records the key it was given. */
function fakePython(report, { exit = 0 } = {}) {
  const dir = fresh();
  const out = join(dir, "key-seen");
  writeFileSync(join(dir, "report.json"), JSON.stringify(report));
  writeFileSync(join(dir, "python3"), `#!/bin/sh\ncat > /dev/null\nprintf '%s' "$TYPESAFE_API_KEY" > '${out}'\n[ ${exit} -ne 0 ] && { echo 'Jev API error 401' >&2; exit ${exit}; }\ncat '${join(dir, "report.json")}'\n`);
  chmodSync(join(dir, "python3"), 0o755);
  return { PATH: `${dir}:${process.env.PATH}`, keySeen: () => readFileSync(out, "utf8") };
}

const PASSING = { paragraphs: [{ n: 1, text: "The export takes 40 seconds.", probs: { invented_scene: 0.05 } }] };
const FLAGGED = { paragraphs: [{ n: 1, text: "Picture this: on Tuesday someone asks.", probs: { invented_scene: 0.93 } }] };

test("check runs the judge when a key is set and exits 0 only when both pass", () => {
  const py = fakePython(PASSING);
  const r = run(["check", "-", "--mode", "post"], "The export takes 40 seconds.\n", { PATH: py.PATH, TYPESAFE_API_KEY: "k" });
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /lint: clean/);
  assert.match(r.stdout, /judge \(Jev\) on -, mode post/);
  assert.match(r.stdout, /PASS: no named flag/);
  assert.doesNotMatch(r.stdout, /JUDGE NOT RUN/);
});

test("check exits 1 when the judge flags a line the lint passed", () => {
  const py = fakePython(FLAGGED);
  const r = run(["check", "-", "--mode", "post"], "Picture this: on Tuesday someone asks.\n", { PATH: py.PATH, TYPESAFE_API_KEY: "k" });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /jev\/invented_scene {2}0\.93/);
  assert.match(r.stdout, /FAIL: 1 flag/);
});

test("any key shape goes through, so a placeholder an egress proxy swaps works", () => {
  const py = fakePython(PASSING);
  run(["check", "-", "--mode", "post"], "The export takes 40 seconds.\n", { PATH: py.PATH, JEV_SLOP_API_KEY: "{{vault:jev}}" });
  assert.equal(py.keySeen(), "{{vault:jev}}");
});

test("check reads the key from ~/.config/typesafe.key like the python does", () => {
  const py = fakePython(PASSING);
  const home = fresh();
  mkdirSync(join(home, ".config"));
  writeFileSync(join(home, ".config", "typesafe.key"), "from-file\n");
  const r = run(["check", "-", "--mode", "post"], "The export takes 40 seconds.\n", { PATH: py.PATH, HOME: home });
  assert.equal(r.status, 0, r.stdout);
  assert.equal(py.keySeen(), "from-file");
});

test("a judge error is not a pass: exit 3 on a clean lint, with the reason top and bottom", () => {
  const py = fakePython(PASSING, { exit: 2 });
  const r = run(["check", "-", "--mode", "post"], "The export takes 40 seconds.\n", { PATH: py.PATH, TYPESAFE_API_KEY: "k" });
  assert.equal(r.status, 3);
  assert.equal(r.stdout.match(/JUDGE NOT RUN: the Jev judge exited 2/g).length, 2);
  assert.match(r.stderr, /Jev API error 401/);
});

test("python3 missing is not a pass either", () => {
  const r = run(["check", "-", "--mode", "post"], "The export takes 40 seconds.\n", { PATH: fresh(), TYPESAFE_API_KEY: "k" });
  assert.equal(r.status, 3);
  assert.match(r.stdout, /JUDGE NOT RUN: python3 was not found/);
});

test("--lint-only skips the judge and still exits 3; a lint error still exits 1", () => {
  const py = fakePython(PASSING);
  const clean = run(["check", "-", "--mode", "post", "--lint-only"], "The export takes 40 seconds.\n", { PATH: py.PATH, TYPESAFE_API_KEY: "k" });
  assert.equal(clean.status, 3);
  assert.match(clean.stdout, /JUDGE NOT RUN: --lint-only was passed/);
  const bad = run(["check", "-", "--mode", "post", "--lint-only"], "It was honestly fine.\n");
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /JUDGE NOT RUN/);
});

test("legal mode never runs the judge and can exit 0 without a key", () => {
  const r = run(["check", "-", "--mode", "legal"], "The licence ends on 1 January.\n");
  assert.equal(r.status, 0);
  assert.doesNotMatch(r.stdout, /JUDGE/);
});

test("check --json carries the judge result, and the not-run block goes to stderr", () => {
  const r = run(["check", "-", "--mode", "post", "--json"], "The export takes 40 seconds.\n");
  assert.equal(r.status, 3);
  const out = JSON.parse(r.stdout);
  assert.equal(out.judge.ran, false);
  assert.match(out.judge.reason, /no Jev key/);
  assert.match(r.stderr, /JUDGE NOT RUN/);
  const py = fakePython(FLAGGED);
  const flagged = JSON.parse(run(["check", "-", "--mode", "post", "--json"], "x\n", { PATH: py.PATH, TYPESAFE_API_KEY: "k" }).stdout);
  assert.equal(flagged.judge.ran, true);
  assert.equal(flagged.judge.files[0].fails[0].flag, "invented_scene");
});

const pyCall = (code, env = {}) =>
  spawnSync("python3", ["-I", "-c", `import importlib.util as u\ns=u.spec_from_file_location("v1", ${JSON.stringify(jevSlop)}); v1=u.module_from_spec(s); s.loader.exec_module(v1)\n${code}`], { encoding: "utf8", env: { PATH: process.env.PATH, ...env } });

test("jev_slop trusts a proxy CA from REQUESTS_CA_BUNDLE, then NODE_EXTRA_CA_CERTS, unless SSL_CERT_FILE is set", () => {
  const dir = fresh();
  const a = join(dir, "a.pem"), b = join(dir, "b.pem");
  writeFileSync(a, "");
  writeFileSync(b, "");
  const pick = (env) => pyCall(`print(v1.ca_file(${JSON.stringify(env)}))`).stdout.trim();
  assert.equal(pick({}), "None");
  assert.equal(pick({ REQUESTS_CA_BUNDLE: a, NODE_EXTRA_CA_CERTS: b }), a);
  assert.equal(pick({ NODE_EXTRA_CA_CERTS: b }), b);
  assert.equal(pick({ REQUESTS_CA_BUNDLE: join(dir, "missing.pem"), NODE_EXTRA_CA_CERTS: b }), b);
  assert.equal(pick({ SSL_CERT_FILE: a, NODE_EXTRA_CA_CERTS: b }), "None", "OpenSSL reads SSL_CERT_FILE itself");
});

test("jev_slop sends its Jev call through HTTPS_PROXY", async () => {
  let seen = "";
  const server = createServer((sock) => {
    sock.once("data", (d) => {
      seen = d.toString().split("\r\n")[0];
      sock.end("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n");
    });
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const proxy = `http://127.0.0.1:${server.address().port}`;
  const code = `import sys\ntry:\n  v1.ask_jev("x", {"q": "Is it?"}, "placeholder", retries=1)\nexcept BaseException as e:\n  print(type(e).__name__)`;
  const child = spawn("python3", ["-I", "-c", `import importlib.util as u\ns=u.spec_from_file_location("v1", ${JSON.stringify(jevSlop)}); v1=u.module_from_spec(s); s.loader.exec_module(v1)\n${code}`], { env: { PATH: process.env.PATH, HTTPS_PROXY: proxy } });
  await new Promise((ok) => child.on("exit", ok));
  server.close();
  assert.match(seen, /^CONNECT api\.typesafe\.ai:443 HTTP\/1\.[01]$/);
});
