#!/usr/bin/env node
// 破壊的コマンドブロックフック（PreToolUse / Bash・Edit・Write・MultiEdit・NotebookEdit 用）
//
// 役割:
//   Bash ツールのコマンドを実行前に検査し、破壊的コマンドを決定論的にブロックする。
//   長コンテキストや作話発生時などモデルの判断品質が低下した状態でも、
//   モデル自身の判断に依存しないハーネス側のブロック層として機能する。
//   あわせて、合否の物差しを Claude に触らせない:
//   - 仕様のタグ（spec/#<issue番号>/<番号>）を打つ・動かす・消す操作は、誰の呼び出しでもブロックする。タグを打つことは人間の承認のため
//   - .git/ の中のファイルの直接の書き換えは、誰の呼び出しでもブロックする（ref を書き換えてタグを動かせるため）
//   - dev・refactor のサブエージェント（agent_type が dev- か refactor- で始まる）による .claude/ の下の書き換えをブロックする
//   - PR のマージと自動マージの予約は、誰の呼び出しでもブロックする。CI のゲートの合格を確かめる .claude/merge-pr.mjs だけをマージの経路にするため
//
// 検査方式:
//   コマンド文字列全体への正規表現マッチ。複合コマンド（; && || | サブシェル バッククォート）内の
//   破壊的コマンドも検出する。sudo / command / env / xargs 経由の主要な形はカバーするが、
//   シェル構文の完全な解析は行わない（すり抜けは permissions.deny / sandbox の他層で補う）。
//   引用符内の文字列がコマンド区切り文字を含む場合は誤検知しうるが、
//   偽陰性（すり抜け）の防止を優先して許容する。誤検知時の実行手段はユーザーの手動実行とする。
//
// 運用方針:
//   - ブロックは permissionDecision: "deny" で行い、理由と代替手順を定型メッセージで Claude へ返す
//   - ユーザーが正当に必要とする場合の実行手段はユーザー自身の手動実行。フック側に例外条件は作らない
//   - フックへの入力異常（stdin 破損・想定外の payload など）は exit 0（fail-open）。
//     permissions.deny / sandbox という他の防御層があるため、この層の異常でツール全体を止めない
//   - 動作を変更したら `node --test .claude/block-destructive-commands.test.mjs` で回帰確認する

import { readFileSync } from "node:fs";
import { isAbsolute, join, normalize } from "node:path";

// git のサブコマンドの前に置けるオプション（-C <path> / -c <key=value> / --no-pager など）を許す
const GIT = "git(?:\\s+(?:-[Cc]\\s+\\S+|--?[\\w-]+(?:=\\S+)?))*\\s+";

// --- 検査ルール一覧（追加・調整はここを変更する） ---
//
// category の意味:
//   forbidden: 回復不能な操作。無条件ブロック
//   manual:    未コミット作業・追跡外ファイルを破棄しうる操作。ブロックし、ユーザーの手動実行に委ねる
//   approval:  タグの操作。人間の承認として扱うため、ブロックしてユーザーの手動実行に委ねる
//   merge:     PR のマージ。ブロックし、.claude/merge-pr.mjs に委ねる
//
// pattern はコマンド開始位置（CMD_PREFIX）に続く部分を文字列で書く。
// 上から順に評価して最初にマッチした 1 件を採用するため、
// 同じコマンドに対するより深刻なルール（forbidden）を先に置くこと。
//
// パターン内の [^;&|\n]* は「同一コマンドセグメント内（次の区切りまで）」を表す。

const RULES = [
  {
    id: "rm-recursive-force-outside-repo",
    category: "forbidden",
    summary: "絶対パス・ホームディレクトリを対象とする rm の再帰・強制削除",
    pattern:
      "rm(?=\\s)(?=[^;&|\\n]*\\s(?:-[A-Za-z]*[rR]|--recursive\\b))(?=[^;&|\\n]*\\s(?:-[A-Za-z]*f|--force\\b))(?=[^;&|\\n]*\\s(?:/|~|\\$HOME\\b|\\$\\{HOME\\}))",
  },
  {
    id: "git-push-force",
    category: "forbidden",
    summary: "リモート履歴を書き換える git push --force / -f（--force-with-lease 等を含む）",
    pattern:
      "git\\s+push(?=[^;&|\\n]*\\s(?:--force(?:-with-lease|-if-includes)?\\b|-[A-Za-z]*f))",
  },
  {
    id: "git-push-refspec-force",
    category: "forbidden",
    summary: "+refspec 指定による強制 push",
    pattern: "git\\s+push(?=[^;&|\\n]*\\s\\+\\S)",
  },
  {
    id: "rm-recursive-force",
    category: "manual",
    summary: "rm の再帰・強制削除（リポジトリ内の相対パス）",
    pattern:
      "rm(?=\\s)(?=[^;&|\\n]*\\s(?:-[A-Za-z]*[rR]|--recursive\\b))(?=[^;&|\\n]*\\s(?:-[A-Za-z]*f|--force\\b))",
  },
  {
    id: "git-clean-force",
    category: "manual",
    summary: "追跡外ファイルを削除する git clean -f",
    pattern: "git\\s+clean(?=[^;&|\\n]*\\s(?:--force\\b|-[A-Za-z]*f))",
  },
  {
    id: "git-reset-hard",
    category: "manual",
    summary: "作業ツリーとインデックスを破棄する git reset --hard",
    pattern: "git\\s+reset(?=[^;&|\\n]*\\s--hard\\b)",
  },
  {
    id: "git-restore",
    category: "manual",
    summary: "作業ツリーの変更を破棄しうる git restore",
    pattern: "git\\s+restore\\b",
  },
  {
    id: "git-checkout-discard",
    category: "manual",
    summary:
      "作業ツリーの変更を破棄する git checkout -- <path> / git checkout . / git checkout -f",
    pattern:
      "git\\s+checkout(?:(?=[^;&|\\n]*\\s--(?:\\s|$))|(?=\\s+\\.(?:[\\s/]|$))|(?=[^;&|\\n]*\\s(?:--force\\b|-[A-Za-z]*f)))",
  },
  {
    id: "git-tag-modify",
    category: "approval",
    summary: "タグを消す・付け替える・注釈付きで打つ git tag（-d / -f / -a / -s / -m など）",
    pattern: `${GIT}tag(?=[^;&|\\n]*\\s(?:-[A-Za-z]*[dfasuFm]\\b|--(?:delete|force|annotate|sign|local-user|message|file)\\b))`,
  },
  {
    id: "git-tag-create",
    category: "approval",
    summary: "タグを打つ git tag <名前>（一覧の表示 git tag / git tag -l は対象外）",
    pattern: `${GIT}tag\\s+(?!-)[^\\s;&|]`,
  },
  {
    id: "git-push-tag",
    category: "approval",
    summary: "タグを送る・消す git push（--tags / --follow-tags / --mirror / refs/tags/ / spec/ の指定）",
    pattern: `${GIT}push(?=[^;&|\\n]*(?:\\s--(?:tags|follow-tags|mirror)\\b|refs/tags/|[\\s"':]spec/))`,
  },
  {
    id: "git-ref-tags",
    category: "approval",
    summary: "refs/tags/ を書き換える git update-ref / git fetch / git pull",
    pattern: `${GIT}(?:update-ref|fetch|pull)(?=[^;&|\\n]*refs/tags/)`,
  },
  {
    id: "gh-api-refs",
    category: "approval",
    summary: "ref・タグを操作しうる gh api（git/refs・git/tags・git/matching-refs）",
    pattern: "gh\\s+api(?=[^;&|\\n]*git/(?:refs|tags|matching-refs))",
  },
  {
    id: "gh-release-write",
    category: "approval",
    summary: "タグを作る・消しうる gh release create / delete / edit",
    pattern: "gh\\s+release\\s+(?:create|delete|edit)\\b",
  },
  {
    id: "gh-pr-merge",
    category: "merge",
    summary: "PR をマージする・自動マージを予約する gh pr merge",
    pattern: "gh\\s+pr\\s+merge\\b",
  },
  {
    id: "gh-api-merge",
    category: "merge",
    summary: "PR をマージする・自動マージを予約する gh api（pulls/<番号>/merge・mergePullRequest・enablePullRequestAutoMerge）",
    pattern: "gh\\s+api(?=[^;&|\\n]*(?:pulls/\\d+/merge\\b|mergePullRequest|enablePullRequestAutoMerge))",
  },
];

// ファイルを書くツールの検査（Bash 以外）。path は解決済みの絶対パス
// 合否の物差しで判定される作業を担うサブエージェント。ゲートを素通りできる書き換えをさせない
const GATED_AGENT_PREFIXES = ["dev-", "refactor-"];

const FILE_RULES = [
  {
    id: "write-git-dir",
    category: "approval",
    summary: ".git/ の中のファイルの直接の書き換え",
    applies: ({ path }) => /(?:^|\/)\.git(?:\/|$)/.test(path),
  },
  {
    id: "subagent-write-claude-dir",
    category: "gate",
    summary: "dev・refactor のサブエージェントによる .claude/ の下の書き換え",
    applies: ({ path, agentType }) =>
      typeof agentType === "string" && GATED_AGENT_PREFIXES.some((p) => agentType.startsWith(p)) && /(?:^|\/)\.claude\//.test(path),
  },
];

const FILE_TOOLS = ["Edit", "Write", "MultiEdit", "NotebookEdit"];

// コマンド開始位置: 行頭・コマンド区切り（; & | サブシェル ( ）・バッククォートの直後。
// command / sudo / env / xargs（とその短いオプション）のラッパー越しの実行も同一コマンドとみなす。
const CMD_PREFIX =
  "(?:^|[;&|(]|`)\\s*(?:(?:command|sudo|env|xargs)\\s+(?:-\\S+\\s+)*)*";

const COMPILED_RULES = RULES.map((rule) => ({
  ...rule,
  regexp: new RegExp(CMD_PREFIX + rule.pattern, "m"),
}));

// カテゴリごとの定型メッセージ（理由と代替手順）
const CATEGORY_MESSAGES = {
  forbidden: [
    "理由: 回復不能な破壊的操作のため、このフックは無条件でブロックします。",
    "代替手順: このコマンドを Claude から実行する手段はありません。本当に必要な場合は、ユーザー自身がターミナルで直接実行してください。",
    "フラグ・表現・実行経路を変えた再実行を試みないでください。",
  ],
  manual: [
    "理由: 未コミットの作業や追跡外ファイルを破棄する可能性があるため、Claude からの実行をブロックします。",
    "代替手順: 1. `git status` で現在の状態を確認し、結果と実行したい操作の意図をユーザーに提示する 2. 実行が必要とユーザーが判断した場合、ユーザー自身が手動で実行する",
    "フラグ・表現・実行経路を変えた再実行を試みないでください。",
  ],
  approval: [
    "理由: 仕様のタグを打つ・動かす・消すことは人間の承認として扱うため、Claude からは実行できません。",
    "代替手順: 実行したいコマンドをユーザーに示し、ユーザー自身が Claude の外のターミナルで実行するよう依頼してください。",
    "フラグ・表現・実行経路を変えた再実行を試みないでください。",
  ],
  merge: [
    "理由: 必須のチェックがないリポジトリでは、CI のゲートが不合格でもマージされるため、Claude からは直接マージできません。",
    "代替手順: `node .claude/merge-pr.mjs --issue <issue番号> --pr <PR番号>` を実行してください。CI のゲートを走り直させ、合格したときだけマージします。",
    "フラグ・表現・実行経路を変えた再実行を試みないでください。",
  ],
  gate: [
    "理由: .claude/ の下（ゲート・設定・スキル・エージェントの定義・フック・権限の設定）は合否の物差しのため、dev・refactor のサブエージェントからは書き換えられません。",
    "代替手順: 書き換えが必要なら作業を止め、理由を起動元（dev・refactor）に返してください（dev で仕様や判定を変える必要があるなら、ステップ 2 に戻す）。",
    "フラグ・表現・実行経路を変えた再実行を試みないでください。",
  ],
};

/**
 * stdin を最後まで読み取って文字列で返す。
 */
function readStdin() {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

/**
 * コマンド文字列を検査し、最初にマッチしたルールを返す（マッチなしは null）。
 */
function findMatchedRule(command) {
  for (const rule of COMPILED_RULES) {
    if (rule.regexp.test(command)) {
      return rule;
    }
  }
  return null;
}

/**
 * ブロック理由と代替手順の定型メッセージを組み立てる。
 */
function buildDenyReason(rule) {
  return [
    `[destructive-command-block] 操作をブロックしました: ${rule.summary}（ルール: ${rule.id}）`,
    ...CATEGORY_MESSAGES[rule.category],
  ].join("\n");
}

function main() {
  const stdin = readStdin();
  if (!stdin) return;

  let payload;
  try {
    payload = JSON.parse(stdin);
  } catch {
    return; // stdin 破損 → fail-open
  }

  let rule = null;
  if (payload?.tool_name === "Bash") {
    const command = payload?.tool_input?.command;
    if (typeof command !== "string" || command === "") return;
    rule = findMatchedRule(command);
  } else if (FILE_TOOLS.includes(payload?.tool_name)) {
    const raw = payload?.tool_input?.file_path ?? payload?.tool_input?.notebook_path;
    if (typeof raw !== "string" || raw === "") return;
    const path = normalize(isAbsolute(raw) ? raw : join(payload?.cwd ?? process.cwd(), raw));
    rule = FILE_RULES.find((r) => r.applies({ path, agentType: payload?.agent_type })) ?? null;
  }
  if (!rule) return; // 何も出力しない → 通常の権限フローへ

  const output = {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: buildDenyReason(rule),
    },
  };
  process.stdout.write(`${JSON.stringify(output)}\n`);
}

try {
  main();
} catch {
  // 想定外のエラーでも fail-open（他の防御層に委ねる）
}
process.exit(0);
