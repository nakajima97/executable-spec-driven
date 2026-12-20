#!/usr/bin/env node
// 使い方: node .claude/merge-pr.mjs --issue <issue番号> --pr <PR番号>
// 終了コード: 0 = マージした / 1 = マージしない（CI のゲートが不合格、PR の状態が違う） / 2 = 判定できない
//
// 必須のチェックがないリポジトリ（ブランチを保護できない private リポジトリなど）では、gh pr merge --auto は待たずにその場でマージする。
// そのため CI のゲートの合格を自分で確かめてからマージする。
// CI の実行は、合格済みでも必ず走らせ直す。gate.yml は pull_request でしか動かず、後から打った仕様のタグでは走り直さないため、
// 既存の結果が古いタグで判定したものかを見分けられない。
// フック（block-destructive-commands.mjs）は Bash からの直接の gh pr merge をブロックし、このスクリプトだけをマージの経路にする
import { spawnSync } from "node:child_process";

const WORKFLOW = "gate.yml";
const POLL_MS = Number(process.env.MERGE_PR_POLL_MS ?? 15000);
const TIMEOUT_MS = Number(process.env.MERGE_PR_TIMEOUT_MS ?? 60 * 60 * 1000);

class Stop extends Error {
  constructor(code, lines) {
    super(lines.join("\n"));
    this.code = code;
  }
}

function gh(args) {
  const r = spawnSync("gh", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Stop(2, [`gh を起動できない: ${r.error.message}`]);
  if (r.status !== 0) throw new Stop(2, [`gh ${args.join(" ")} が失敗した（終了コード ${r.status}）: ${(r.stderr || "").trim()}`]);
  return r.stdout;
}

const ghJson = (args) => JSON.parse(gh(args));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if ((key !== "--issue" && key !== "--pr") || !/^[1-9]\d*$/.test(value ?? "")) {
      throw new Stop(2, ["使い方: node .claude/merge-pr.mjs --issue <issue番号> --pr <PR番号>"]);
    }
    args[key.slice(2)] = value;
  }
  if (!args.issue || !args.pr) throw new Stop(2, ["使い方: node .claude/merge-pr.mjs --issue <issue番号> --pr <PR番号>"]);
  return args;
}

function viewPr(pr) {
  return ghJson(["pr", "view", pr, "--json", "number,state,headRefName,headRefOid,url"]);
}

function checkPr(pr, issue) {
  if (pr.state !== "OPEN") throw new Stop(1, [`PR #${pr.number} は開いていない（${pr.state}）ので、マージしない`]);
  if (!new RegExp(`^(?:feature|refactor)/${issue}-`).test(pr.headRefName)) {
    throw new Stop(2, [`PR #${pr.number} のブランチ ${pr.headRefName} は、issue #${issue} のブランチ（feature/${issue}- か refactor/${issue}-）ではない`]);
  }
}

function findRun(sha) {
  const runs = ghJson(["run", "list", "--workflow", WORKFLOW, "--commit", sha, "--event", "pull_request", "--limit", "20", "--json", "databaseId,headSha,status,conclusion,attempt,createdAt,url"])
    .filter((r) => r.headSha === sha)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (runs.length === 0) {
    throw new Stop(2, [`PR の head ${sha} で走った CI のゲート（${WORKFLOW}）が見つからない。ブランチが push されているか、${WORKFLOW} が置かれているかを確かめる`]);
  }
  return runs[0];
}

const viewRun = (id) => ghJson(["run", "view", String(id), "--json", "databaseId,headSha,status,conclusion,attempt,url"]);

async function waitRun(id, done) {
  const deadline = Date.now() + TIMEOUT_MS;
  for (;;) {
    const run = viewRun(id);
    if (done(run)) return run;
    if (Date.now() > deadline) throw new Stop(2, [`CI のゲートの実行 ${run.url} が ${TIMEOUT_MS / 60000} 分で終わらなかった`]);
    await sleep(POLL_MS);
  }
}

async function main() {
  const { issue, pr: prNumber } = parseArgs(process.argv.slice(2));
  const pr = viewPr(prNumber);
  checkPr(pr, issue);
  const sha = pr.headRefOid;

  const found = findRun(sha);
  const before = await waitRun(found.databaseId, (r) => r.status === "completed");
  gh(["run", "rerun", String(before.databaseId)]);
  const run = await waitRun(before.databaseId, (r) => r.attempt > before.attempt && r.status === "completed");

  const lines = [`CI のゲート: ${run.url}（${run.attempt} 回目の実行、head ${sha}）`];
  if (run.conclusion !== "success") {
    throw new Stop(1, [...lines, `結果: ${run.conclusion}。マージしない`]);
  }
  lines.push("結果: success");

  const now = viewPr(prNumber);
  checkPr(now, issue);
  if (now.headRefOid !== sha) {
    throw new Stop(1, [...lines, `確かめている間に PR の head が ${now.headRefOid} に変わったので、マージしない`]);
  }
  // --match-head-commit: この時点から gh がマージするまでの間に head が変わったら、GitHub がマージを拒む
  gh(["pr", "merge", prNumber, "--squash", "--match-head-commit", sha]);
  const merged = viewPr(prNumber);
  if (merged.state !== "MERGED") throw new Stop(2, [...lines, `gh pr merge は成功したが、PR #${prNumber} の状態が ${merged.state} のまま`]);
  lines.push(`PR #${prNumber} をマージした: ${merged.url}`);
  return lines;
}

try {
  process.stdout.write(`${(await main()).join("\n")}\n`);
} catch (e) {
  process.stdout.write(`${e instanceof Stop ? e.message : `想定外のエラー: ${e.stack ?? e}`}\n`);
  process.exit(e instanceof Stop ? e.code : 2);
}
