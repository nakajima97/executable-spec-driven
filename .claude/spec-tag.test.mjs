import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const SPEC_TAG = join(dirname(fileURLToPath(import.meta.url)), "spec-tag.mjs");
const dirs = [];

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop(), { recursive: true, force: true });
});

function sh(cwd, cmd, args) {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")}: ${r.stderr}`);
  return r.stdout;
}

const BASE_CONFIG = {
  specPatterns: ["**/*.int.test.ts", "**/presentational/", "openapi.yaml"],
  baseRef: "main",
  checks: { lint: "true", ok: "true" },
  always: ["ok"],
};

// main に初期状態をコミットし、feature ブランチでステップ 2・3 の作業をした状態を作る
function setupRepo(config = BASE_CONFIG) {
  const dir = mkdtempSync(join(tmpdir(), "spec-tag-test-"));
  dirs.push(dir);
  sh(dir, "git", ["init", "-q", "-b", "main"]);
  sh(dir, "git", ["config", "user.email", "test@example.com"]);
  sh(dir, "git", ["config", "user.name", "test"]);
  write(dir, ".claude/gate.config.json", JSON.stringify(config));
  write(dir, "openapi.yaml", "openapi: 3.1.0\n");
  write(dir, "src/app.ts", "export const a = 1;\n");
  sh(dir, "git", ["add", "-A"]);
  sh(dir, "git", ["commit", "-q", "-m", "init"]);
  sh(dir, "git", ["switch", "-q", "-c", "feature"]);
  // ステップ 2 でコミットした仕様
  write(dir, "openapi.yaml", "openapi: 3.1.0\npaths: {}\n");
  write(dir, "src/presentational/List/index.tsx", "export const List = () => null;\n");
  sh(dir, "git", ["add", "-A"]);
  sh(dir, "git", ["commit", "-q", "-m", "#1 仕様の途中まで"]);
  // ステップ 3 で作った、まだコミットしていないファイル
  write(dir, "src/list.int.test.ts", "test('a', () => {});\n");
  write(dir, "package.json", "{}\n");
  return dir;
}

function write(dir, path, content) {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), content);
}

function run(dir, args = ["--issue", "1"]) {
  const r = spawnSync("node", [SPEC_TAG, ...args], { cwd: dir, encoding: "utf8" });
  return { code: r.status, out: r.stdout };
}

const filesAt = (dir, ref) => sh(dir, "git", ["ls-tree", "-r", "--name-only", ref]).trim().split("\n");

describe("試し実行", () => {
  test("保護されるファイルと保護されないファイルを一覧にし、コミットもタグもしない", () => {
    const dir = setupRepo();
    const head = sh(dir, "git", ["rev-parse", "HEAD"]);
    const { code, out } = run(dir, ["--issue", "1", "--dry-run"]);
    assert.equal(code, 0, out);
    assert.match(out, /## 保護されるファイル（spec\/#1 で固定）\n- openapi\.yaml\n- src\/list\.int\.test\.ts\n- src\/presentational\/List\/index\.tsx\n/);
    assert.match(out, /## 保護されないファイル\n- package\.json\n/);
    assert.equal(sh(dir, "git", ["rev-parse", "HEAD"]), head);
    assert.equal(sh(dir, "git", ["tag"]), "");
  });
});

describe("ゲートの設定", () => {
  test("ステップ 3 で変えた設定は、仕様と一緒にタグで固定する", () => {
    const dir = setupRepo();
    write(dir, ".claude/gate.config.json", JSON.stringify({ ...BASE_CONFIG, checks: { lint: "true", ok: "true", e2e: "true" } }));
    const { code, out } = run(dir);
    assert.equal(code, 0, out);
    assert.ok(filesAt(dir, "spec/#1").includes(".claude/gate.config.json"));
    assert.equal(sh(dir, "git", ["diff", "--name-only", "spec/#1", "HEAD", "--", ".claude/gate.config.json"]), "");
  });
});

describe("タグを打つ", () => {
  test("仕様だけのコミットにタグを打ち、残りは後のコミットにする", () => {
    const dir = setupRepo();
    const { code, out } = run(dir);
    assert.equal(code, 0, out);
    const tagged = filesAt(dir, "spec/#1");
    assert.ok(tagged.includes("src/list.int.test.ts"));
    assert.ok(!tagged.includes("package.json"));
    assert.ok(filesAt(dir, "HEAD").includes("package.json"));
    assert.equal(sh(dir, "git", ["status", "--porcelain"]), "");
    assert.deepEqual(sh(dir, "git", ["log", "--format=%s", "-2"]).trim().split("\n"), ["#1 仕様に伴う変更をコミットする", "#1 仕様を確定する"]);
  });

  test("仕様がすでにすべてコミット済みなら、HEAD にタグを打つ", () => {
    const dir = setupRepo();
    sh(dir, "git", ["add", "src/list.int.test.ts"]);
    sh(dir, "git", ["commit", "-q", "-m", "#1 テスト"]);
    const head = sh(dir, "git", ["rev-parse", "HEAD"]).trim();
    assert.equal(run(dir).code, 0);
    assert.equal(sh(dir, "git", ["rev-parse", "spec/#1^{commit}"]).trim(), head);
  });

  test("lint が落ちたら、コミットもタグもしない", () => {
    const dir = setupRepo({ ...BASE_CONFIG, checks: { lint: "echo 'src/list.int.test.ts: 1:1 error' && exit 1", ok: "true" } });
    const head = sh(dir, "git", ["rev-parse", "HEAD"]);
    const { code, out } = run(dir);
    assert.equal(code, 1);
    assert.match(out, /## lint: 不合格/);
    assert.match(out, /1:1 error/);
    assert.equal(sh(dir, "git", ["rev-parse", "HEAD"]), head);
    assert.equal(sh(dir, "git", ["tag"]), "");
  });

  test("checks に lint がなければ、lint は対象外として進める", () => {
    const dir = setupRepo({ ...BASE_CONFIG, checks: { ok: "true" } });
    const { code, out } = run(dir);
    assert.equal(code, 0, out);
    assert.match(out, /lint がないため対象外/);
  });

  test("タグがすでにあれば打たない", () => {
    const dir = setupRepo();
    sh(dir, "git", ["tag", "spec/#1"]);
    const { code, out } = run(dir);
    assert.equal(code, 1);
    assert.match(out, /すでにある/);
  });

  test("ステージ済みの変更があれば打たない", () => {
    const dir = setupRepo();
    sh(dir, "git", ["add", "package.json"]);
    const { code, out } = run(dir);
    assert.equal(code, 1);
    assert.match(out, /ステージ/);
  });

  test("--issue がなければ判定できない（終了コード 2）", () => {
    const dir = setupRepo();
    assert.equal(run(dir, ["--dry-run"]).code, 2);
  });
});
