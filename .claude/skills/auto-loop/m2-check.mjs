#!/usr/bin/env node
// 自動マージの条件 M2（変更が「人間の確認が必須な領域」に1件も含まれない）を判定する。
// 使い方: node .claude/skills/auto-loop/m2-check.mjs <worktree> [--base origin/main] [--head HEAD]
// 読み取り専用（git diff のみ）。事前の `git fetch origin main` は呼び出し側で行う。
// 出力: JSON（stdout）。終了コード 0 = 該当なし（M2 を満たす）/ 1 = 該当あり / 2 = 判定できない（M2 を満たさない扱い）
// 呼び出し側は終了コード 0 に加えて JSON の `"satisfied": true` を確認する（何も出力されない経路を満たす扱いにしないため）
//
// ── プロジェクトごとに設定する箇所 ──
// 下の AREAS・AUTH_GUARD・TESTS は、導入時にプロジェクトの構成に合わせて書き換える
// （`docs/architecture/`・`docs/specs/technical-environment.md` を見て決める）。
// `<…>` で囲んだプレースホルダが1つでも残っている間は、終了コード 2（判定できない = M2 を満たさない）を返す。
// 設定漏れのまま検査が素通りして自動マージされるのを防ぐため。
// 該当するファイルが存在しない領域（例: DB を持たない）は、プレースホルダを消して `patterns: []` にし、
// `notApplicable` に理由を書く。該当する構成が無い検出（例: 認証ガードをルート定義ファイルで登録しない）は `null` にする。
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

// パターンはリポジトリルート起点。末尾が `/` ならそのディレクトリ配下すべて、
// `*` は `/` をまたがない任意の文字列、それ以外はファイルパスの完全一致。
const AREAS = [
  {
    // データの形は後から覆すコストが高い。マイグレーションの適用先や設定がデプロイ設定・エントリポイントに
    // 書かれている構成では、それらも含める
    area: "DB スキーマ・マイグレーション",
    patterns: [
      "<マイグレーションのディレクトリ>/",
      "<スキーマ定義ファイル>",
      "<DB / ORM の設定ファイル>",
      "<DB のバインディングやマイグレーションの設定を持つデプロイ設定ファイル>",
    ],
  },
  {
    // 認証の入口（middleware の登録と認証ガード）。各モジュールでの認証ガードの登録がルート定義と同じファイルにある
    // 構成では、パスではなく下の AUTH_GUARD で検出する。個々の処理の中の認可はパスで押さえられないため対象にせず、
    // 別途の規約・セキュリティの調査（/compliance-audit 等）で検出する
    area: "認証・認可",
    patterns: [
      "<認証・CSRF 等の middleware のディレクトリ>/",
      "<middleware・認証ガードを登録するエントリポイント>",
      "<フロントエンドの認証ガード・認証機能のディレクトリ>/",
    ],
  },
  {
    // 新規ライブラリの追加はユーザー承認が必須（.claude/rules/core.md）。パッケージマネージャの設定が
    // 依存のサプライチェーン対策を持つこともある
    area: "依存関係",
    patterns: [
      "<依存定義ファイル（例: package.json・*/package.json・composer.json・pyproject.toml）>",
      "<ロックファイル（例: package-lock.json・pnpm-lock.yaml・poetry.lock・composer.lock）>",
      "<パッケージマネージャ・ワークスペースの設定ファイル（例: .npmrc・pnpm-workspace.yaml）>",
    ],
  },
  {
    // ループ自身のルール。誤りが以降のすべての実行に広がる。scripts/ の wt-new.sh・wt-rm.sh は、
    // ループが毎回使う worktree の作成・削除（ブランチの削除を含む）を担う
    area: "ループのルール",
    patterns: [".claude/", "CLAUDE.md", "scripts/"],
  },
  {
    // 人間が持つ決定の置き場
    area: "ADR・仕様・アーキテクチャ定義",
    patterns: ["docs/adr/", "docs/specs/", "docs/architecture/"],
  },
  {
    // CI ワークフローそのもの（M3 のゲート）
    area: "GitHub の設定",
    patterns: [".github/"],
  },
  {
    // 検査を緩めたまま M3 の「CI がすべて成功」を満たせてしまう設定。テストの共通 setup とテスト用のスタブは、
    // 書き換えるとテスト全体を緩められる。依存関係ルールの検査に既知違反リストを持つ構成では、ファイルを移動する
    // リファクタがそのリストも書き換えるため自動マージの対象から外れるが、これは受け入れている
    area: "CI の検査を決める設定ファイル",
    patterns: [
      "<フォーマッタ・リンタの設定ファイル>",
      "<型チェックの設定ファイル（例: tsconfig*.json）>",
      "<テストランナーの共有設定ファイル>",
      "<テストの共通 setup・テスト用スタブの置き場>/",
      "<ビルド設定ファイル>",
      "<依存関係ルール・アーキテクチャ制約の検査設定やその検査テスト>",
    ],
  },
];

// 認証ガードの登録: 認証ガードをモジュールごとのルート定義ファイルで登録する構成（例: `.use("*", requireAuth)`）では、
// そのファイルはルート定義も兼ねており、パスで対象にするとバックエンドのほとんどの変更が外れるため、
// middleware の登録か import を含む行の増減で判定する。該当する構成が無ければ null にする
const AUTH_GUARD = {
  // git diff -G に渡す正規表現（例: "\\.use\\(|middleware/"）
  regex: "<middleware の登録・import を表す正規表現>",
  // 対象の pathspec（例: ["src/backend/src/", ":!*.test.ts"]）
  pathspecs: ["<バックエンドのソースディレクトリ>/", ":!<テストファイルの pathspec（例: *.test.ts）>"],
};

// テストの無効化・削除の検出。値はプロジェクトの言語・テストランナーに合わせて置き換える。
// 例（JavaScript / TypeScript のテストランナー〈it / test / describe 形式〉）:
//   pathspecs: ["*.test.ts", "*.test.tsx"]
//   disableRegex: "\\b(it|test|describe|suite)(\\.[A-Za-z]+)*\\.(skip|only|todo|fails|skipIf|runIf)\\b|\\b(xit|xtest|xdescribe)\\("
//   declarationRegex: "(it|test)(\\.[A-Za-z]+)*[(`]"
// 例（pytest）: pathspecs ["test_*.py", "*_test.py"]・disableRegex "@pytest\\.mark\\.(skip|xfail)"・declarationRegex "def test_"
// 例（PHPUnit）: pathspecs ["*Test.php"]・disableRegex "markTestSkipped|markTestIncomplete"・declarationRegex "public function test"
const TESTS = {
  // テストファイルの pathspec
  pathspecs: ["<テストファイルの pathspec>"],
  // テストを無効化する修飾子を含む行を表す正規表現（git diff -G に渡す）
  disableRegex: "<テストを無効化する修飾子の正規表現>",
  // テストケースの宣言を表す正規表現（行頭の空白の後に続く部分。差分行の +/- の判定はスクリプトが付ける）
  declarationRegex: "<テストケースの宣言の正規表現>",
};

const PLACEHOLDER = /<[^<>]+>/;

function findPlaceholders() {
  const found = [];
  for (const { area, patterns } of AREAS) {
    for (const p of patterns) if (PLACEHOLDER.test(p)) found.push(`AREAS「${area}」: ${p}`);
  }
  if (AUTH_GUARD !== null) {
    if (PLACEHOLDER.test(AUTH_GUARD.regex)) found.push(`AUTH_GUARD.regex: ${AUTH_GUARD.regex}`);
    for (const p of AUTH_GUARD.pathspecs) if (PLACEHOLDER.test(p)) found.push(`AUTH_GUARD.pathspecs: ${p}`);
  }
  for (const p of TESTS.pathspecs) if (PLACEHOLDER.test(p)) found.push(`TESTS.pathspecs: ${p}`);
  if (PLACEHOLDER.test(TESTS.disableRegex)) found.push(`TESTS.disableRegex: ${TESTS.disableRegex}`);
  if (PLACEHOLDER.test(TESTS.declarationRegex)) found.push(`TESTS.declarationRegex: ${TESTS.declarationRegex}`);
  return found;
}

function toRegExp(pattern) {
  const body = pattern
    .split("*")
    .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join("[^/]*");
  return new RegExp(pattern.endsWith("/") ? `^${body}` : `^${body}$`);
}

export function matchAreas(file) {
  const hits = [];
  for (const { area, patterns } of AREAS) {
    for (const pattern of patterns) {
      if (toRegExp(pattern).test(file)) hits.push({ file, area, pattern });
    }
  }
  return hits;
}

function git(worktree, args) {
  const r = spawnSync("git", ["-C", worktree, ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) {
    throw new Error(`git ${args.join(" ")} が失敗した（終了コード ${r.status}）: ${(r.stderr || "").trim()}`);
  }
  return r.stdout;
}

const lines = (s) => s.split("\n").filter((l) => l.length > 0);

// --name-only の出力は -z で NUL 区切りにして読む。-z が無いと非 ASCII を含むパスが
// `"docs/specs/\347..."` のように C 形式で引用され、領域のパターンに一致しなくなる
const nameOnly = (worktree, args) =>
  git(worktree, ["diff", "--name-only", "-z", ...args])
    .split("\0")
    .filter((f) => f.length > 0);

function main(argv) {
  const opts = { base: "origin/main", head: "HEAD" };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--base" || argv[i] === "--head") {
      if (argv[i + 1] === undefined) throw new Error(`${argv[i]} に値がない`);
      opts[argv[i].slice(2)] = argv[++i];
    } else rest.push(argv[i]);
  }
  if (rest.length !== 1) throw new Error("worktree のパスを1つ指定する");

  const placeholders = findPlaceholders();
  if (placeholders.length > 0) {
    throw new Error(
      `m2-check.mjs の設定に未設定のプレースホルダが残っている（プロジェクトの構成に合わせて置き換える）: ${placeholders.join(" / ")}`,
    );
  }

  const worktree = rest[0];
  const range = `${opts.base}...${opts.head}`;

  // --no-renames: 領域の外へ移動したファイルの移動元も一覧に出すため
  const changedFiles = nameOnly(worktree, ["--no-renames", range]);
  const pathHits = changedFiles.flatMap(matchAreas);

  const contentHits = [];

  if (AUTH_GUARD !== null) {
    const authFiles = nameOnly(worktree, ["--no-renames", "-G", AUTH_GUARD.regex, range, "--", ...AUTH_GUARD.pathspecs]);
    if (authFiles.length > 0) contentHits.push({ check: "認証ガードの登録", files: authFiles });
  }

  // テストの無効化: skip・only・todo などの修飾子を含む行の増減
  const disableFiles = nameOnly(worktree, ["-M", "-G", TESTS.disableRegex, range, "--", ...TESTS.pathspecs]);
  if (disableFiles.length > 0) contentHits.push({ check: "テストの無効化", files: disableFiles });

  // テストの削除: テストケースの宣言の削除行数が追加行数より多い。-M は移動だけのファイルを数えないため
  const diff = lines(git(worktree, ["diff", "-M", "-U0", range, "--", ...TESTS.pathspecs]));
  const removedRe = new RegExp(`^-[ \\t]*(?:${TESTS.declarationRegex})`);
  const addedRe = new RegExp(`^\\+[ \\t]*(?:${TESTS.declarationRegex})`);
  const removed = diff.filter((l) => removedRe.test(l)).length;
  const added = diff.filter((l) => addedRe.test(l)).length;
  if (removed > added) contentHits.push({ check: "テストの削除", removed, added });

  const satisfied = pathHits.length === 0 && contentHits.length === 0;
  const notApplicable = AREAS.filter((a) => a.patterns.length === 0).map((a) => ({ area: a.area, reason: a.notApplicable ?? "" }));
  console.log(
    JSON.stringify(
      {
        satisfied,
        range,
        changedFiles: changedFiles.length,
        pathHits,
        contentHits,
        testDeclarations: { removed, added },
        notApplicable,
        authGuardCheck: AUTH_GUARD === null ? "該当なし" : "実施",
      },
      null,
      2,
    ),
  );
  return satisfied ? 0 : 1;
}

// 直接実行されたときだけ判定する（matchAreas を import したときは走らせない）。シンボリックリンク経由の
// パスで起動されても一致するよう、実体のパスどうしで比べる
const isMain = (() => {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.log(JSON.stringify({ satisfied: false, error: String(e.message || e) }, null, 2));
    process.exitCode = 2;
  }
}
