#!/usr/bin/env node
// 使い方: node .claude/skills/find-refactoring/scripts/list-targets.mjs [--config <path>] [<glob> ...]
// <glob> を渡すと、その範囲に絞る。git の :(glob) pathspec として解釈する（末尾が / ならその下すべて）
// 出力: JSON { files: [{ path, lines }], totalLines, excluded: { <理由>: [path] } }
// 終了コード: 0 = 一覧を出した / 2 = 判定できない
import { spawnSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIG_PATH, GateError, parseConfig } from "../../../gate.mjs";

// 規約の対象ではない、またはリファクタで変えられない場所。
// 仕様（specPatterns）とテストは、変えると振る舞いの固定が崩れるため対象にしない
const FIXED_EXCLUDES = [".claude/", ".github/", "docs/"];

// .gitattributes でこれらが立っているファイルは、プロジェクトが「書いたコードではない」と宣言している
const NON_SOURCE_ATTRS = ["linguist-generated", "linguist-vendored", "linguist-documentation"];

const toPathspec = (pattern) => `:(glob)${pattern.endsWith("/") ? `${pattern}**` : pattern}`;

function git(cwd, args) {
  const r = spawnSync("git", ["-c", "core.quotePath=false", "-C", cwd, ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw new GateError(`git ${args.join(" ")} が失敗した（終了コード ${r.status}）: ${(r.stderr || "").trim()}`);
  return r.stdout;
}

const splitNul = (s) => s.split("\0").filter((f) => f.length > 0);

const lsFiles = (cwd, patterns) => splitNul(git(cwd, ["ls-files", "-z", "--", ...patterns.map(toPathspec)]));

function nonSourceFiles(cwd, files) {
  if (files.length === 0) return new Set();
  const r = spawnSync("git", ["-C", cwd, "check-attr", "-z", "--stdin", ...NON_SOURCE_ATTRS], {
    input: files.join("\0") + "\0",
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  if (r.status !== 0) throw new GateError(`git check-attr が失敗した: ${(r.stderr || "").trim()}`);
  // -z の出力は <path> NUL <attr> NUL <value> NUL の繰り返し
  const parts = r.stdout.split("\0");
  const result = new Set();
  for (let i = 0; i + 2 < parts.length; i += 3) {
    if (parts[i + 2] === "set" || parts[i + 2] === "true") result.add(parts[i]);
  }
  return result;
}

function readText(cwd, file) {
  const buf = readFileSync(join(cwd, file));
  if (buf.subarray(0, 8000).includes(0)) return null;
  return buf.toString("utf8");
}

const countLines = (text) => (text.length === 0 ? 0 : text.split("\n").length - (text.endsWith("\n") ? 1 : 0));

export function listTargets({ cwd, config, globs }) {
  const all = globs.length > 0 ? lsFiles(cwd, globs) : lsFiles(cwd, ["**"]);
  const testPatterns = config.testNaming ? [...config.testNaming.patterns, ...config.testNaming.allowed] : [];
  const groups = [
    ["仕様（specPatterns）", new Set(lsFiles(cwd, config.specPatterns))],
    ["テスト（testNaming）", new Set(testPatterns.length > 0 ? lsFiles(cwd, testPatterns) : [])],
    [`固定の除外（${FIXED_EXCLUDES.join("・")}）`, new Set(lsFiles(cwd, FIXED_EXCLUDES))],
    [`.gitattributes（${NON_SOURCE_ATTRS.join("・")}）`, nonSourceFiles(cwd, all)],
  ];
  const excluded = Object.fromEntries(groups.map(([name]) => [name, []]));
  excluded["バイナリ"] = [];
  excluded["作業ツリーにない"] = [];
  const files = [];
  for (const path of all) {
    const hit = groups.find(([, set]) => set.has(path));
    if (hit) {
      excluded[hit[0]].push(path);
      continue;
    }
    let text;
    try {
      text = readText(cwd, path);
    } catch {
      excluded["作業ツリーにない"].push(path);
      continue;
    }
    if (text === null) {
      excluded["バイナリ"].push(path);
      continue;
    }
    files.push({ path, lines: countLines(text) });
  }
  return { files, totalLines: files.reduce((n, f) => n + f.lines, 0), excluded };
}

function main(argv) {
  const cwd = process.cwd();
  let configPath = CONFIG_PATH;
  const globs = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--config") {
      if (argv[i + 1] === undefined) throw new GateError("--config に値がない");
      configPath = argv[++i];
    } else if (argv[i].startsWith("--")) {
      throw new GateError(`未知の引数: ${argv[i]}`);
    } else {
      globs.push(argv[i]);
    }
  }
  let raw;
  try {
    raw = readFileSync(join(cwd, configPath), "utf8");
  } catch {
    throw new GateError(`設定ファイルが読めない: ${configPath}`);
  }
  const result = listTargets({ cwd, config: parseConfig(raw), globs });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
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
    process.stderr.write(`${e instanceof GateError ? e.message : String(e?.stack ?? e)}\n`);
    process.exitCode = 2;
  }
}
