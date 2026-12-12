#!/usr/bin/env node
// 実行記録のトークン消費量を集計する（読み取り専用）。
// 使い方: node .claude/skills/auto-loop/token-usage.mjs <セッションID> [<セッションID> ...]
// トランスクリプト（~/.claude/projects/<スラッグ>/<セッションID>.jsonl と <セッションID>/subagents/agent-*.jsonl）を
// セッションIDで全プロジェクトディレクトリから探す（スラッグは組み立てない。cwd の取り違えや置換規則のずれで見失うため）。
// 出力: {"input_tokens","output_tokens","cache_creation_input_tokens","cache_read_input_tokens","missing":[見つからなかったID]}
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.join(os.homedir(), ".claude", "projects");
const projectDirs = fs
  .readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => path.join(root, d.name));

// message.id -> usage。同一 message.id の応答が複数行に記録されることがあり、サブエージェントの記録では
// ストリーミング途中の行（output_tokens が小さい）が混ざるため、最後に書かれた行（最終値）で上書きする
const seen = new Map();
const missing = [];
for (const sessionId of process.argv.slice(2)) {
  const files = [];
  for (const dir of projectDirs) {
    const main = path.join(dir, `${sessionId}.jsonl`);
    if (!fs.existsSync(main)) continue;
    files.push(main);
    const sub = path.join(dir, sessionId, "subagents");
    if (!fs.existsSync(sub)) continue;
    for (const name of fs.readdirSync(sub)) {
      if (name.startsWith("agent-") && name.endsWith(".jsonl")) files.push(path.join(sub, name));
    }
  }
  if (files.length === 0) {
    missing.push(sessionId);
    continue;
  }
  for (const f of files) {
    for (const line of fs.readFileSync(f, "utf8").split("\n")) {
      if (!line.trim()) continue;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      if (entry.type !== "assistant") continue;
      const msg = entry.message;
      if (!msg || !msg.usage || !msg.id) continue;
      seen.set(msg.id, msg.usage);
    }
  }
}

// 4フィールドは1つの合計値に足し合わせず、フィールドごとに別々の数値として出す
const t = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
for (const u of seen.values()) {
  for (const k of Object.keys(t)) t[k] += u[k] || 0;
}
console.log(JSON.stringify({ ...t, missing }));
