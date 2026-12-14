#!/usr/bin/env node
// 使い方: node .claude/skills/find-refactoring/scripts/covered.mjs --violations <json> [--lcov <path>]
// <json> は [{ "id": <文字列か整数>, "path": "<リポジトリからの相対パス>", "start": <行>, "end": <行> }]
// 出力: JSON [{ id, path, start, end, status, uncoveredLines }]
//   status: covered = 範囲の実行される行がすべて通っている / uncovered = 通っていない行がある
//           no-data = 範囲に実行される行がない（型の宣言だけ、など） / not-in-report = カバレッジにファイルがない
//   起票してよいのは covered だけ。ほかは、振る舞いが結合テストで固定されているとは言えない
// 終了コード: 0 = 判定した / 2 = 判定できない
import { readFileSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_LCOV = "coverage/lcov.info";

class CoverageError extends Error {}

// LCOV の SF は、ツールによって絶対パス・実行したディレクトリからの相対パスのどちらもある
export function parseLcov(text) {
  const files = new Map();
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("SF:")) {
      const path = line.slice(3);
      current = files.get(path) ?? { path, hits: new Map() };
      files.set(path, current);
    } else if (line.startsWith("DA:") && current) {
      const [no, hits] = line.slice(3).split(",");
      const n = Number(no);
      // 同じファイルが複数回出たとき（テストの実行単位ごとに出すツールがある）は、通った回数を足す
      current.hits.set(n, (current.hits.get(n) ?? 0) + Number(hits));
    } else if (line === "end_of_record") {
      current = null;
    }
  }
  return files;
}

// LCOV のパスをリポジトリからの相対パスに直す。直せないものは末尾一致で探す（モノレポでサブディレクトリから実行した場合）
export function findRecord(files, { repoRoot, lcovDir, path }) {
  const byRepoPath = new Map();
  for (const rec of files.values()) {
    const candidates = isAbsolute(rec.path) ? [rec.path] : [resolve(repoRoot, rec.path), resolve(lcovDir, rec.path)];
    for (const abs of candidates) {
      const rel = relative(repoRoot, abs).split("\\").join("/");
      if (!rel.startsWith("..")) byRepoPath.set(rel, mergeInto(byRepoPath.get(rel), rec));
    }
  }
  if (byRepoPath.has(path)) return byRepoPath.get(path);
  const suffixMatches = [...files.values()].filter((rec) => path.endsWith(`/${rec.path.replace(/^\.\//, "")}`));
  return suffixMatches.length === 1 ? suffixMatches[0] : null;
}

function mergeInto(existing, rec) {
  if (!existing || existing === rec) return rec;
  const hits = new Map(existing.hits);
  for (const [n, h] of rec.hits) hits.set(n, (hits.get(n) ?? 0) + h);
  return { path: existing.path, hits };
}

export function judge(files, ctx, v) {
  const rec = findRecord(files, { ...ctx, path: v.path });
  if (!rec) return { ...v, status: "not-in-report", uncoveredLines: [] };
  const lines = [...rec.hits.keys()].filter((n) => n >= v.start && n <= v.end).sort((a, b) => a - b);
  if (lines.length === 0) return { ...v, status: "no-data", uncoveredLines: [] };
  const uncoveredLines = lines.filter((n) => rec.hits.get(n) === 0);
  return { ...v, status: uncoveredLines.length === 0 ? "covered" : "uncovered", uncoveredLines };
}

function parseViolations(raw) {
  let list;
  try {
    list = JSON.parse(raw);
  } catch (e) {
    throw new CoverageError(`違反の一覧が JSON として読めない: ${e.message}`);
  }
  if (!Array.isArray(list)) throw new CoverageError("違反の一覧は配列にする");
  list.forEach((v, i) => {
    const ok =
      v && (typeof v.id === "string" || Number.isInteger(v.id)) && typeof v.path === "string" && Number.isInteger(v.start) && Number.isInteger(v.end) && v.start >= 1 && v.end >= v.start;
    if (!ok) throw new CoverageError(`違反の一覧の ${i} 番目は { id（文字列か整数）, path, start, end }（1 <= start <= end）にする`);
  });
  return list;
}

function main(argv) {
  const opts = { lcov: DEFAULT_LCOV };
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i].replace(/^--/, "");
    if (!["violations", "lcov"].includes(key)) throw new CoverageError(`未知の引数: ${argv[i]}`);
    if (argv[i + 1] === undefined) throw new CoverageError(`${argv[i]} に値がない`);
    opts[key] = argv[i + 1];
  }
  if (opts.violations === undefined) throw new CoverageError("--violations <json> を指定する");
  const repoRoot = process.cwd();
  const lcovPath = resolve(repoRoot, opts.lcov);
  let text;
  try {
    text = readFileSync(lcovPath, "utf8");
  } catch {
    throw new CoverageError(`カバレッジが読めない: ${opts.lcov}。checks の coverage:int を実行して LCOV を出力する`);
  }
  const files = parseLcov(text);
  if (files.size === 0) throw new CoverageError(`${opts.lcov} に SF の記録がない。LCOV 形式で出力されているかを確かめる`);
  const violations = parseViolations(readFileSync(resolve(repoRoot, opts.violations), "utf8"));
  const ctx = { repoRoot, lcovDir: dirname(lcovPath) };
  process.stdout.write(`${JSON.stringify(violations.map((v) => judge(files, ctx, v)), null, 2)}\n`);
}

const isMain = (() => {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    process.stderr.write(`${e instanceof CoverageError ? e.message : String(e?.stack ?? e)}\n`);
    process.exitCode = 2;
  }
}
