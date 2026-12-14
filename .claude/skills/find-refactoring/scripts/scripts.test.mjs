import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseConfig } from "../../../gate.mjs";
import { judge, parseLcov } from "./covered.mjs";
import { listTargets } from "./list-targets.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const dirs = [];

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop(), { recursive: true, force: true });
});

function repo(files) {
  const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "find-refactoring-"));
  dirs.push(dir);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  for (const args of [["init", "-q"], ["add", "-A"], ["-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "init"]]) {
    const r = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
    if (r.status !== 0) throw new Error(r.stderr);
  }
  return dir;
}

const CONFIG = parseConfig(
  JSON.stringify({
    specPatterns: ["**/*.int.test.ts", "src/components/presentational/"],
    testNaming: { patterns: ["**/*.test.ts"], allowed: ["**/*.int.test.ts", "**/*.unit.test.ts"] },
    checks: { ok: "true" },
    always: ["ok"],
  }),
);

describe("list-targets", () => {
  test("仕様・テスト・.claude/・docs/・生成コード・バイナリを除き、行数を数える", () => {
    const cwd = repo({
      "src/a.ts": "a\nb\n",
      "src/b.ts": "x",
      "src/a.int.test.ts": "t\n",
      "src/a.unit.test.ts": "t\n",
      "src/components/presentational/Button/index.tsx": "p\n",
      "src/gen/api.ts": "g\n",
      ".gitattributes": "src/gen/** linguist-generated\n",
      ".claude/gate.mjs": "x\n",
      "docs/coding-standards/naming.md": "# n\n",
      "assets/logo.png": Buffer.from([0x89, 0x50, 0x00, 0x01]),
    });
    const r = listTargets({ cwd, config: CONFIG, globs: [] });
    assert.deepEqual(
      r.files.map((f) => [f.path, f.lines]),
      [
        [".gitattributes", 1],
        ["src/a.ts", 2],
        ["src/b.ts", 1],
      ],
    );
    assert.equal(r.totalLines, 4);
    assert.deepEqual(r.excluded["仕様（specPatterns）"], ["src/a.int.test.ts", "src/components/presentational/Button/index.tsx"]);
    assert.deepEqual(r.excluded["テスト（testNaming）"], ["src/a.unit.test.ts"]);
    assert.deepEqual(r.excluded["バイナリ"], ["assets/logo.png"]);
    assert.ok(r.excluded["固定の除外（.claude/・.github/・docs/）"].includes(".claude/gate.mjs"));
    assert.deepEqual(r.excluded[".gitattributes（linguist-generated・linguist-vendored・linguist-documentation）"], ["src/gen/api.ts"]);
  });

  test("glob を渡すと、その範囲に絞る", () => {
    const cwd = repo({ "src/auth/login.ts": "l\n", "src/order/list.ts": "o\n" });
    const r = listTargets({ cwd, config: CONFIG, globs: ["src/auth/"] });
    assert.deepEqual(
      r.files.map((f) => f.path),
      ["src/auth/login.ts"],
    );
  });

  test("CLI は設定が読めなければ終了コード 2", () => {
    const cwd = repo({ "src/a.ts": "a\n" });
    const r = spawnSync("node", [join(HERE, "list-targets.mjs")], { cwd, encoding: "utf8" });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /設定ファイルが読めない/);
  });
});

describe("covered", () => {
  const LCOV = ["SF:src/a.ts", "DA:1,1", "DA:2,3", "DA:3,0", "end_of_record", "SF:/repo/src/b.ts", "DA:5,2", "end_of_record", ""].join("\n");
  const files = parseLcov(LCOV);
  const ctx = { repoRoot: "/repo", lcovDir: "/repo/coverage" };

  test("範囲の実行される行がすべて通っていれば covered、1 行でも通っていなければ uncovered", () => {
    assert.equal(judge(files, ctx, { id: "1", path: "src/a.ts", start: 1, end: 2 }).status, "covered");
    const r = judge(files, ctx, { id: "2", path: "src/a.ts", start: 2, end: 3 });
    assert.equal(r.status, "uncovered");
    assert.deepEqual(r.uncoveredLines, [3]);
  });

  test("絶対パスの SF もリポジトリからの相対パスで探す", () => {
    assert.equal(judge(files, ctx, { id: "3", path: "src/b.ts", start: 5, end: 5 }).status, "covered");
  });

  test("範囲に実行される行がなければ no-data、ファイルがなければ not-in-report", () => {
    assert.equal(judge(files, ctx, { id: "4", path: "src/a.ts", start: 10, end: 20 }).status, "no-data");
    assert.equal(judge(files, ctx, { id: "5", path: "src/c.ts", start: 1, end: 1 }).status, "not-in-report");
  });

  test("サブディレクトリから実行したツールの相対パスは、末尾一致で探す", () => {
    const sub = parseLcov(["SF:src/x.ts", "DA:1,1", "end_of_record"].join("\n"));
    const r = judge(sub, { repoRoot: "/repo", lcovDir: "/repo/coverage" }, { id: "6", path: "apps/web/src/x.ts", start: 1, end: 1 });
    assert.equal(r.status, "covered");
  });

  test("CLI は整数の id も受け付ける", () => {
    const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "covered-"));
    dirs.push(dir);
    mkdirSync(join(dir, "coverage"));
    writeFileSync(join(dir, "coverage/lcov.info"), ["SF:src/a.ts", "DA:1,1", "end_of_record", ""].join("\n"));
    writeFileSync(join(dir, "v.json"), JSON.stringify([{ id: 1, path: "src/a.ts", start: 1, end: 1 }]));
    const r = spawnSync("node", [join(HERE, "covered.mjs"), "--violations", "v.json"], { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout)[0].status, "covered");
  });

  test("同じファイルが複数回出たら、通った回数を足す", () => {
    const twice = parseLcov(["SF:src/a.ts", "DA:1,0", "end_of_record", "SF:src/a.ts", "DA:1,2", "end_of_record"].join("\n"));
    assert.equal(judge(twice, ctx, { id: "7", path: "src/a.ts", start: 1, end: 1 }).status, "covered");
  });
});
