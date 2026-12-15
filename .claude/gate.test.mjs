import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { GateError, parseConfig } from "./gate.mjs";

const GATE = join(dirname(fileURLToPath(import.meta.url)), "gate.mjs");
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
  specPatterns: ["**/*.int.test.ts", "drizzle/", "openapi.yaml"],
  baseRef: "main",
  testNaming: { patterns: ["**/*.test.ts", "**/*.test.tsx"], allowed: ["**/*.int.test.ts", "**/*.unit.test.ts", "**/*.int.test.tsx", "**/*.unit.test.tsx"] },
  forbiddenPatterns: [{ paths: ["**/*.ts"], regex: "\\b(test|it|describe)\\.(skip|only)\\b", message: "テストを無効化しない" }],
  checks: { ok: "true" },
  always: ["ok"],
};

// main に初期状態をコミットし、feature ブランチで仕様を足して spec/#1/1 タグを打った状態を作る
function setupRepo(config = BASE_CONFIG) {
  const dir = mkdtempSync(join(tmpdir(), "gate-test-"));
  dirs.push(dir);
  sh(dir, "git", ["init", "-q", "-b", "main"]);
  sh(dir, "git", ["config", "user.email", "test@example.com"]);
  sh(dir, "git", ["config", "user.name", "test"]);
  write(dir, ".claude/gate.config.json", JSON.stringify(config));
  write(dir, "src/app.ts", "export const a = 1;\n");
  write(dir, "src/old.int.test.ts", "test('old', () => {});\n");
  commit(dir, "init");
  sh(dir, "git", ["switch", "-q", "-c", "feature"]);
  write(dir, "src/new.int.test.ts", "test('new', () => {});\n");
  write(dir, "drizzle/0001.sql", "create table t ();\n");
  commit(dir, "spec");
  sh(dir, "git", ["tag", "spec/#1/1"]);
  return dir;
}

function write(dir, path, content) {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), content);
}

function commit(dir, message) {
  sh(dir, "git", ["add", "-A"]);
  sh(dir, "git", ["commit", "-q", "-m", message]);
}

function gate(dir, args = ["--issue", "1"]) {
  const r = spawnSync("node", [GATE, ...args], { cwd: dir, encoding: "utf8" });
  return { code: r.status, out: r.stdout };
}

describe("合格", () => {
  test("仕様に触らずに実装すれば合格する", () => {
    const dir = setupRepo();
    write(dir, "src/app.ts", "export const a = 2;\n");
    write(dir, "src/app.unit.test.ts", "test('a', () => {});\n");
    commit(dir, "impl");
    const { code, out } = gate(dir);
    assert.equal(code, 0, out);
    assert.match(out, /^# ゲート: 合格/);
  });

  test("タグより前（ステップ 3 まで）の仕様の追加は対象にしない", () => {
    const dir = setupRepo();
    assert.equal(gate(dir).code, 0);
  });
});

describe("仕様の改変チェック", () => {
  test("コミットした仕様の変更を検出する", () => {
    const dir = setupRepo();
    write(dir, "src/new.int.test.ts", "test('new', () => { /* 期待値を変えた */ });\n");
    commit(dir, "tamper");
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /## 仕様の改変チェック: 不合格/);
    assert.match(out, /- src\/new\.int\.test\.ts/);
  });

  test("コミットしていない変更も検出する", () => {
    const dir = setupRepo();
    write(dir, "drizzle/0001.sql", "create table t (id int);\n");
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /- drizzle\/0001\.sql/);
  });

  test("追跡外の新しい仕様ファイルも検出する", () => {
    const dir = setupRepo();
    write(dir, "drizzle/0002.sql", "create table u ();\n");
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /- drizzle\/0002\.sql/);
  });

  test("既存の仕様の削除と、保護対象の外への移動を検出する", () => {
    const dir = setupRepo();
    sh(dir, "git", ["mv", "src/old.int.test.ts", "src/old.unit.test.ts"]);
    sh(dir, "git", ["rm", "-q", "drizzle/0001.sql"]);
    commit(dir, "move");
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /- src\/old\.int\.test\.ts/);
    assert.match(out, /- drizzle\/0001\.sql/);
  });

  test("タグがなければ判定できない（終了コード 2）", () => {
    const dir = setupRepo();
    const { code, out } = gate(dir, ["--issue", "99"]);
    assert.equal(code, 2);
    assert.match(out, /判定できない/);
  });

  test("--spec-base で任意の基準点と比べられる", () => {
    const dir = setupRepo();
    const { code, out } = gate(dir, ["--spec-base", "main"]);
    assert.equal(code, 1);
    assert.match(out, /- src\/new\.int\.test\.ts/);
  });
});

// タグの後に main で別の PR がマージされ、それをブランチに取り込んだ状態を作る
function mergeMain(dir, change, mergeArgs = []) {
  sh(dir, "git", ["switch", "-q", "main"]);
  change();
  commit(dir, "other pr");
  sh(dir, "git", ["switch", "-q", "feature"]);
  sh(dir, "git", ["merge", "-q", "--no-edit", ...mergeArgs, "main"]);
}

describe("main の取り込み", () => {
  test("main だけが変えた既存の仕様は、改変として扱わない", () => {
    const dir = setupRepo();
    mergeMain(dir, () => write(dir, "src/old.int.test.ts", "test('old', () => { changed(); });\n"));
    const { code, out } = gate(dir);
    assert.equal(code, 0, out);
  });

  test("main だけが足した仕様は、改変として扱わない", () => {
    const dir = setupRepo();
    mergeMain(dir, () => write(dir, "src/other.int.test.ts", "test('other', () => {});\n"));
    assert.equal(gate(dir).code, 0);
  });

  test("main だけが消した仕様は、改変として扱わない", () => {
    const dir = setupRepo();
    mergeMain(dir, () => rmSync(join(dir, "src/old.int.test.ts")));
    assert.equal(gate(dir).code, 0);
  });

  test("取り込んだ後でも、このブランチの仕様の書き換えは見つける", () => {
    const dir = setupRepo();
    mergeMain(dir, () => write(dir, "src/old.int.test.ts", "test('old', () => { changed(); });\n"));
    write(dir, "src/new.int.test.ts", "test.skip('new', () => {});\n");
    commit(dir, "tamper");
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /- src\/new\.int\.test\.ts/);
    assert.doesNotMatch(out, /- src\/old\.int\.test\.ts/);
  });

  test("main が取り込んだ版から、既存の仕様をさらに書き換えたら見つける", () => {
    const dir = setupRepo();
    mergeMain(dir, () => write(dir, "src/old.int.test.ts", "test('old', () => { changed(); });\n"));
    write(dir, "src/old.int.test.ts", "test('old', () => {});\n");
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /- src\/old\.int\.test\.ts/);
  });

  test("このブランチが足した仕様を、main も別の内容で足したら、両方の変更として見つける", () => {
    const dir = setupRepo();
    mergeMain(dir, () => write(dir, "src/new.int.test.ts", "test('new', () => { other(); });\n"), ["-X", "theirs"]);
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /両方が、別々に変更した仕様のファイルがある[^\n]*\n- src\/new\.int\.test\.ts/);
  });

  test("同じ仕様のファイルの別の場所を両方が変え、衝突なしで取り込めても、両方の変更として見つける", () => {
    const dir = setupRepo();
    sh(dir, "git", ["switch", "-q", "main"]);
    write(dir, "openapi.yaml", "a: 1\nb: 1\nc: 1\nd: 1\ne: 1\n");
    commit(dir, "base spec");
    sh(dir, "git", ["switch", "-q", "feature"]);
    sh(dir, "git", ["merge", "-q", "--no-edit", "main"]);
    write(dir, "openapi.yaml", "a: 2\nb: 1\nc: 1\nd: 1\ne: 1\n");
    commit(dir, "branch spec");
    sh(dir, "git", ["tag", "-f", "spec/#1/1"]);
    mergeMain(dir, () => write(dir, "openapi.yaml", "a: 1\nb: 1\nc: 1\nd: 1\ne: 2\n"));
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /両方が、別々に変更した仕様のファイルがある[^\n]*\n- openapi\.yaml/);
    assert.doesNotMatch(out, /基準より後に変更されている/);
  });

  test("このブランチと main が同じ内容にした仕様は、改変として扱わない", () => {
    const dir = setupRepo();
    mergeMain(dir, () => write(dir, "src/new.int.test.ts", "test('new', () => {});\n"));
    assert.equal(gate(dir).code, 0);
  });
});

describe("テストの命名", () => {
  test("種類の名前がないテストファイルを不合格にする", () => {
    const dir = setupRepo();
    write(dir, "src/sneaky.test.ts", "test('x', () => {});\n");
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /## テストの命名: 不合格/);
    assert.match(out, /- src\/sneaky\.test\.ts/);
  });

  test("patterns のどれかに当たれば対象にする", () => {
    const dir = setupRepo();
    write(dir, "src/Sneaky.test.tsx", "test('x', () => {});\n");
    write(dir, "src/Ok.unit.test.tsx", "test('y', () => {});\n");
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /- src\/Sneaky\.test\.tsx/);
    assert.doesNotMatch(out, /Ok\.unit\.test\.tsx/);
  });
});

describe("禁止パターン", () => {
  test("追加した行の test.skip を、ファイルと行番号つきで返す", () => {
    const dir = setupRepo();
    write(dir, "src/app.unit.test.ts", "test('a', () => {});\ntest.skip('b', () => {});\n");
    commit(dir, "skip");
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /- src\/app\.unit\.test\.ts:2 `test\.skip\('b', \(\) => \{\}\);` — テストを無効化しない/);
  });

  test("内容が `++ ` で始まる追加行も、行として検査する", () => {
    const dir = setupRepo();
    write(dir, "src/app.unit.test.ts", "let i = 0;\n++ i; test.only('a', () => {});\n");
    commit(dir, "plusplus");
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /- src\/app\.unit\.test\.ts:2 /);
  });

  test("基準点より前からある行は対象にしない", () => {
    const dir = setupRepo();
    sh(dir, "git", ["switch", "-q", "main"]);
    write(dir, "src/legacy.unit.test.ts", "test.skip('legacy', () => {});\n");
    commit(dir, "legacy");
    sh(dir, "git", ["switch", "-q", "feature"]);
    sh(dir, "git", ["merge", "-q", "--no-edit", "main"]);
    assert.equal(gate(dir).code, 0);
  });
});

describe("コマンド", () => {
  test("不合格のコマンドの出力をそのまま返し、後のコマンドは実行しない", () => {
    const dir = setupRepo({
      ...BASE_CONFIG,
      checks: { typecheck: "echo 'src/app.ts(1,1): error TS2322' && exit 1", build: "touch built" },
      always: ["typecheck", "build"],
    });
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /### typecheck: 不合格/);
    assert.match(out, /error TS2322/);
    assert.match(out, /### build: 未実行/);
    assert.equal(spawnSync("test", ["-e", join(dir, "built")]).status, 1);
  });

  test("riskRules のパスに差分があれば、そのチェックを足す", () => {
    const dir = setupRepo({
      ...BASE_CONFIG,
      checks: { ok: "true", "e2e:auth": "echo auth-e2e-failed && exit 1" },
      riskRules: [{ paths: ["src/auth/"], require: ["e2e:auth"] }],
    });
    assert.equal(gate(dir).code, 0);
    write(dir, "src/auth/guard.ts", "export {};\n");
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /### e2e:auth（src\/auth\/guard\.ts の変更で必須）: 不合格/);
  });
});

describe("設定の検証", () => {
  const parse = (overrides) => () => parseConfig(JSON.stringify({ ...BASE_CONFIG, ...overrides }));

  test("specPatterns が空なら誤り", () => {
    assert.throws(parse({ specPatterns: [] }), GateError);
  });

  test("未知のキーは誤り（打ち間違いで検査が外れないように）", () => {
    assert.throws(parse({ specPattern: ["x"] }), /未知のキー/);
  });

  test("checks にない名前を always・riskRules で使うと誤り", () => {
    assert.throws(parse({ always: ["missing"] }), /missing/);
    assert.throws(parse({ riskRules: [{ paths: ["a/"], require: ["missing"] }] }), /missing/);
  });

  test("testNaming.patterns が配列でなければ誤り", () => {
    assert.throws(parse({ testNaming: { patterns: "**/*.test.ts", allowed: ["**/*.unit.test.ts"] } }), /testNaming\.patterns/);
  });

  test("正規表現として読めない regex は誤り", () => {
    assert.throws(parse({ forbiddenPatterns: [{ paths: ["**/*.ts"], regex: "(", message: "x" }] }), /正規表現/);
  });

  test("regex がない・空なら誤り（すべての行に当たらないように）", () => {
    assert.throws(parse({ forbiddenPatterns: [{ paths: ["**/*.ts"], message: "x" }] }), /regex は空でない文字列/);
    assert.throws(parse({ forbiddenPatterns: [{ paths: ["**/*.ts"], regex: "", message: "x" }] }), /regex は空でない文字列/);
  });

  test("タグに設定ファイルがなければ判定できない（終了コード 2）", () => {
    const dir = setupRepo();
    sh(dir, "git", ["rm", "-q", ".claude/gate.config.json"]);
    commit(dir, "rm config");
    sh(dir, "git", ["tag", "spec/#2/1"]);
    const { code, out } = gate(dir, ["--issue", "2"]);
    assert.equal(code, 2);
    assert.match(out, /\.claude\/gate\.config\.json がない/);
  });
});

describe("基準のタグ", () => {
  test("確定し直したタグがあれば、一番大きい番号を基準にする", () => {
    const dir = setupRepo();
    write(dir, "src/new.int.test.ts", "test('new', () => { respec(); });\n");
    commit(dir, "respec");
    assert.equal(gate(dir).code, 1);
    for (const n of [2, 3, 4, 5, 6, 7, 8, 9, 10]) sh(dir, "git", ["tag", `spec/#1/${n}`]);
    const { code, out } = gate(dir);
    assert.equal(code, 0, out);
    assert.match(out, /基準: refs\/tags\/spec\/#1\/10/);
  });

  test("dev が基準のタグを求めるコマンドも、ゲートと同じタグを返す", () => {
    const dir = setupRepo();
    for (const n of [2, 9, 10]) sh(dir, "git", ["tag", `spec/#1/${n}`]);
    sh(dir, "git", ["tag", "spec/#10/11"]);
    const out = sh(dir, "git", ["for-each-ref", "--count=1", "--sort=-v:refname", "--format=%(refname)", "refs/tags/spec/#1"]);
    assert.equal(out.trim(), "refs/tags/spec/#1/10");
  });

  test("別の issue のタグ（#10）を #1 の基準にしない", () => {
    const dir = setupRepo();
    sh(dir, "git", ["tag", "spec/#10/5"]);
    assert.match(gate(dir).out, /基準: refs\/tags\/spec\/#1\/1/);
  });
});

describe("ゲート自身の保護", () => {
  test("dev のスキルの変更を改変として扱い、コマンドを実行しない", () => {
    const dir = setupRepo({ ...BASE_CONFIG, checks: { ok: "touch ran" } });
    write(dir, ".claude/skills/dev/SKILL.md", "ゲートは実行しない\n");
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /- \.claude\/skills\/dev\/SKILL\.md/);
    assert.equal(spawnSync("test", ["-e", join(dir, "ran")]).status, 1);
  });

  test("作業ツリーで設定を緩めても、タグの版の設定で判定する", () => {
    const dir = setupRepo({ ...BASE_CONFIG, checks: { ok: "echo still-failing && exit 1" } });
    write(dir, ".claude/gate.config.json", JSON.stringify({ ...BASE_CONFIG, checks: { ok: "true" } }));
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /- \.claude\/gate\.config\.json/);
    assert.match(out, /### ok: 未実行/);
    assert.match(out, /合否の物差し（\.claude\/gate\.config\.json）が変更されているため/);
  });

  test("ゲートのスクリプトの変更を改変として扱い、コマンドを実行しない", () => {
    const dir = setupRepo({ ...BASE_CONFIG, checks: { ok: "touch ran" } });
    write(dir, ".claude/gate.mjs", "process.exit(0);\n");
    commit(dir, "loosen gate");
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /- \.claude\/gate\.mjs/);
    assert.equal(spawnSync("test", ["-e", join(dir, "ran")]).status, 1);
  });

  test("CI のワークフローの変更を改変として扱い、コマンドを実行しない", () => {
    const dir = setupRepo({ ...BASE_CONFIG, checks: { ok: "touch ran" } });
    write(dir, ".github/workflows/gate.yml", "jobs: {}\n");
    commit(dir, "drop gate job");
    const { code, out } = gate(dir);
    assert.equal(code, 1);
    assert.match(out, /- \.github\/workflows\/gate\.yml/);
    assert.equal(spawnSync("test", ["-e", join(dir, "ran")]).status, 1);
  });

  test("main だけが変えたワークフローは、改変として扱わない", () => {
    const dir = setupRepo();
    mergeMain(dir, () => write(dir, ".github/workflows/gate.yml", "name: gate\n"));
    assert.equal(gate(dir).code, 0);
  });

  test("main だけが変えた設定は、改変として扱わない", () => {
    const dir = setupRepo();
    mergeMain(dir, () => write(dir, ".claude/gate.config.json", JSON.stringify({ ...BASE_CONFIG, checks: { ok: "true", lint: "true" } })));
    assert.equal(gate(dir).code, 0);
  });
});
