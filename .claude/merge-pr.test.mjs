import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, test } from "node:test";
import { fileURLToPath } from "node:url";

const MERGE_PR = join(dirname(fileURLToPath(import.meta.url)), "merge-pr.mjs");
const SHA = "a".repeat(40);
const dirs = [];

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop(), { recursive: true, force: true });
});

const FAKE_GH = `#!/usr/bin/env node
const { readFileSync, writeFileSync, appendFileSync } = require("node:fs");
const dir = process.env.FAKE_GH_DIR;
const statePath = dir + "/state.json";
const s = JSON.parse(readFileSync(statePath, "utf8"));
const args = process.argv.slice(2);
appendFileSync(dir + "/calls.log", JSON.stringify(args) + "\\n");
const save = () => writeFileSync(statePath, JSON.stringify(s));
const out = (v) => process.stdout.write(JSON.stringify(v));
const [a, b] = args;
if (a === "pr" && b === "view") {
  const pr = s.prViews.length > 1 ? s.prViews.shift() : s.prViews[0];
  save();
  out(pr);
} else if (a === "run" && b === "list") {
  out(s.runs);
} else if (a === "run" && b === "view") {
  const run = s.runViews.length > 1 ? s.runViews.shift() : s.runViews[0];
  save();
  out(run);
} else if (a === "run" && b === "rerun") {
  if (s.rerunFails) { process.stderr.write("rerun failed"); process.exit(1); }
} else if (a === "pr" && b === "merge") {
  if (s.mergeFails) { process.stderr.write("Head branch was modified"); process.exit(1); }
} else {
  process.stderr.write("unexpected: " + args.join(" "));
  process.exit(1);
}
`;

const pr = (over = {}) => ({ number: 4, state: "OPEN", headRefName: "feature/2-foo", headRefOid: SHA, url: "https://example.test/pull/4", ...over });
const run = (over = {}) => ({ databaseId: 50, headSha: SHA, status: "completed", conclusion: "failure", attempt: 1, createdAt: "2026-12-20T00:00:00Z", url: "https://example.test/runs/50", ...over });

function runMergePr(state, args = ["--issue", "2", "--pr", "4"]) {
  const dir = mkdtempSync(join(tmpdir(), "merge-pr-test-"));
  dirs.push(dir);
  writeFileSync(join(dir, "gh"), FAKE_GH);
  chmodSync(join(dir, "gh"), 0o755);
  writeFileSync(join(dir, "state.json"), JSON.stringify(state));
  writeFileSync(join(dir, "calls.log"), "");
  const r = spawnSync(process.execPath, [MERGE_PR, ...args], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, FAKE_GH_DIR: dir, MERGE_PR_POLL_MS: "1", MERGE_PR_TIMEOUT_MS: "300" },
  });
  const calls = readFileSync(join(dir, "calls.log"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, calls };
}

const merges = (calls) => calls.filter(([a, b]) => a === "pr" && b === "merge");
const reruns = (calls) => calls.filter(([a, b]) => a === "run" && b === "rerun");

test("古い実行が不合格でも走り直させ、合格したら head を固定してマージする", () => {
  const r = runMergePr({
    prViews: [pr(), pr(), pr({ state: "MERGED" })],
    runs: [run()],
    runViews: [run(), run({ attempt: 2, status: "in_progress", conclusion: "" }), run({ attempt: 2, conclusion: "success" })],
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(reruns(r.calls), [["run", "rerun", "50"]]);
  assert.deepEqual(merges(r.calls), [["pr", "merge", "4", "--squash", "--match-head-commit", SHA]]);
  assert.match(r.stdout, /PR #4 をマージした/);
});

test("合格済みの実行も、走り直させた結果で判定する", () => {
  const r = runMergePr({
    prViews: [pr(), pr(), pr({ state: "MERGED" })],
    runs: [run({ conclusion: "success" })],
    runViews: [run({ conclusion: "success" }), run({ attempt: 2, conclusion: "failure" })],
  });
  assert.equal(r.status, 1);
  assert.equal(reruns(r.calls).length, 1);
  assert.deepEqual(merges(r.calls), []);
  assert.match(r.stdout, /結果: failure。マージしない/);
});

test("走り直させる前の実行が終わっていなければ、終わるまで待つ", () => {
  const r = runMergePr({
    prViews: [pr(), pr(), pr({ state: "MERGED" })],
    runs: [run({ status: "in_progress", conclusion: "" })],
    runViews: [run({ status: "in_progress", conclusion: "" }), run(), run({ attempt: 2, conclusion: "success" })],
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const order = r.calls.map(([a, b]) => `${a} ${b}`);
  assert.ok(order.indexOf("run rerun") > order.indexOf("run view") + 1, order.join(", "));
});

test("走り直しの間に PR の head が変わったら、マージしない", () => {
  const r = runMergePr({
    prViews: [pr(), pr({ headRefOid: "b".repeat(40) })],
    runs: [run()],
    runViews: [run(), run({ attempt: 2, conclusion: "success" })],
  });
  assert.equal(r.status, 1);
  assert.deepEqual(merges(r.calls), []);
  assert.match(r.stdout, /head が b+ に変わった/);
});

test("PR の head で走った CI のゲートがなければ、判定できない", () => {
  const r = runMergePr({ prViews: [pr()], runs: [run({ headSha: "c".repeat(40) })], runViews: [run()] });
  assert.equal(r.status, 2);
  assert.deepEqual(reruns(r.calls), []);
  assert.deepEqual(merges(r.calls), []);
});

test("開いていない PR はマージしない", () => {
  const r = runMergePr({ prViews: [pr({ state: "MERGED" })], runs: [run()], runViews: [run()] });
  assert.equal(r.status, 1);
  assert.deepEqual(reruns(r.calls), []);
});

test("issue のブランチでない PR は、判定できない", () => {
  const r = runMergePr({ prViews: [pr({ headRefName: "feature/20-other" })], runs: [run()], runViews: [run()] });
  assert.equal(r.status, 2);
  assert.deepEqual(reruns(r.calls), []);
});

test("走り直しが終わらなければ、マージせずに判定できないで止まる", () => {
  const r = runMergePr({
    prViews: [pr()],
    runs: [run()],
    runViews: [run(), run({ attempt: 2, status: "in_progress", conclusion: "" })],
  });
  assert.equal(r.status, 2);
  assert.deepEqual(merges(r.calls), []);
});

test("gh pr merge が失敗したら、判定できないで止まる", () => {
  const r = runMergePr({
    prViews: [pr()],
    runs: [run()],
    runViews: [run(), run({ attempt: 2, conclusion: "success" })],
    mergeFails: true,
  });
  assert.equal(r.status, 2);
  assert.match(r.stdout, /Head branch was modified/);
});

test("引数が足りなければ、何もしない", () => {
  const r = runMergePr({ prViews: [pr()], runs: [], runViews: [] }, ["--issue", "2"]);
  assert.equal(r.status, 2);
  assert.deepEqual(r.calls, []);
});
