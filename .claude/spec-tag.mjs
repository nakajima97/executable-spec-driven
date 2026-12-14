#!/usr/bin/env node
// 使い方: node .claude/spec-tag.mjs --issue <issue番号> [--dry-run] [--config <path>]
// 終了コード: 0 = 仕様をコミットした（--dry-run では、コミットできる） / 1 = できない / 2 = 判定できない
// タグは打たない。タグを打つことを人間の承認とし、Claude にはタグを操作させないため。打つコマンドを出力して人間に渡す
import { spawnSync } from "node:child_process";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GATE_PATTERNS, GateError, changedFiles, parseConfig, specTagNumbers, specTagPrefix } from "./gate.mjs";

const OUTPUT_TAIL_LINES = 200;

function git(cwd, args) {
  const r = spawnSync("git", ["-c", "core.quotePath=false", "-C", cwd, ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) {
    throw new GateError(`git ${args.join(" ")} が失敗した（終了コード ${r.status}）: ${(r.stderr || "").trim()}`);
  }
  return r.stdout;
}

// サンドボックスは、保護された名前の場所に、文字デバイスなどの通常でないファイルを置くことがある。それらをコミットしないため
function isCommittable(cwd, file) {
  try {
    const st = lstatSync(join(cwd, file));
    return st.isFile() || st.isSymbolicLink();
  } catch {
    return true;
  }
}

// 合否の物差しも仕様と一緒にタグで固定する。ゲートはタグの版と比べるため、タグの後のコミットに回すと改変になる
const protectedPatterns = (config) => [...config.specPatterns, ...GATE_PATTERNS];

export function classify(cwd, config) {
  const base = git(cwd, ["merge-base", config.baseRef, "HEAD"]).trim();
  const all = changedFiles(cwd, base, ["**"]).filter((f) => isCommittable(cwd, f));
  const spec = new Set(changedFiles(cwd, base, protectedPatterns(config)));
  return {
    protectedFiles: all.filter((f) => spec.has(f)),
    unprotectedFiles: all.filter((f) => !spec.has(f)),
  };
}

function tail(output) {
  const lines = output.replace(/\n$/, "").split("\n");
  if (lines.length <= OUTPUT_TAIL_LINES) return lines.join("\n");
  return [`（先頭の ${lines.length - OUTPUT_TAIL_LINES} 行を省略）`, ...lines.slice(-OUTPUT_TAIL_LINES)].join("\n");
}

function runLint(cwd, config) {
  const command = config.checks.lint;
  if (command === undefined) return { ok: true, lines: ["checks に lint がないため対象外"] };
  const r = spawnSync(command, { cwd, shell: true, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (r.status === 0) return { ok: true, lines: [`\`${command}\``] };
  const status = r.error ? `起動できない: ${r.error.message}` : r.signal ? `シグナル ${r.signal}` : `終了コード ${r.status}`;
  return {
    ok: false,
    lines: [`\`${command}\``, `不合格（${status}）`, "```", tail(`${r.stdout ?? ""}${r.stderr ?? ""}`), "```", "直し方: 上の出力のエラーを直してから、もう一度実行する。タグの後は仕様のファイルを直せないため"],
  };
}

function hasStaged(cwd) {
  return spawnSync("git", ["-C", cwd, "diff", "--cached", "--quiet"]).status === 1;
}

export function specTag({ cwd, config, issue, dryRun }) {
  const ref = `${specTagPrefix(issue)}${(specTagNumbers(cwd, issue).at(-1) ?? 0) + 1}`;
  const tag = ref.slice("refs/tags/".length);
  if (hasStaged(cwd)) {
    return { ok: false, title: "コミットできない", lines: ["ステージ済みの変更がある。仕様とそれ以外を分けてコミットするため、ステージを空にしてから実行する"] };
  }

  const { protectedFiles, unprotectedFiles } = classify(cwd, config);
  const lint = runLint(cwd, config);
  const lists = [
    `## 保護されるファイル（${tag} で固定）`,
    ...(protectedFiles.length > 0 ? protectedFiles.map((f) => `- ${f}`) : ["なし"]),
    "",
    "## 保護されないファイル",
    ...(unprotectedFiles.length > 0 ? unprotectedFiles.map((f) => `- ${f}`) : ["なし"]),
  ];
  const report = (title, ok) => ({ ok, title, lines: [`## lint: ${lint.ok ? "合格" : "不合格"}`, ...lint.lines, "", ...lists] });

  if (!lint.ok) return report("コミットできない", false);
  if (dryRun) return report(`試し実行（${tag} を打つ準備ができる）`, true);

  if (protectedFiles.length > 0) {
    git(cwd, ["add", "-A", "--", ...protectedFiles.map((f) => `:(literal)${f}`)]);
    if (hasStaged(cwd)) git(cwd, ["commit", "-q", "-m", `#${issue} 仕様を確定する`]);
  }
  const specCommit = git(cwd, ["rev-parse", "HEAD"]).trim();
  if (unprotectedFiles.length > 0) {
    git(cwd, ["add", "-A", "--", ...unprotectedFiles.map((f) => `:(literal)${f}`)]);
    if (hasStaged(cwd)) git(cwd, ["commit", "-q", "-m", `#${issue} 仕様に伴う変更をコミットする`]);
  }
  const result = report(`${tag} を打つ準備ができた（${specCommit.slice(0, 7)}）`, true);
  result.tag = tag;
  result.commit = specCommit;
  result.lines.push(
    "",
    "## 人間が実行するコマンド（承認）",
    "仕様と判定を承認するなら、Claude の外のターミナルで実行する:",
    "```",
    `git tag "${tag}" ${specCommit} && git push origin "${ref}"`,
    "```",
  );
  return result;
}

export function formatReport({ title, lines }) {
  return [`# 仕様のタグ: ${title}`, "", ...lines].join("\n").replace(/\n*$/, "\n");
}

function parseArgs(argv) {
  const opts = { dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (key === "--dry-run") {
      opts.dryRun = true;
      continue;
    }
    if (!["--issue", "--config"].includes(key)) throw new GateError(`未知の引数: ${key}`);
    if (argv[i + 1] === undefined) throw new GateError(`${key} に値がない`);
    opts[key.slice(2)] = argv[++i];
  }
  if (opts.issue === undefined || !/^[1-9]\d*$/.test(opts.issue)) throw new GateError("--issue <issue番号> を指定する");
  return opts;
}

function main(argv) {
  const opts = parseArgs(argv);
  const cwd = git(process.cwd(), ["rev-parse", "--show-toplevel"]).trim();
  const configPath = opts.config === undefined ? join(cwd, ".claude/gate.config.json") : isAbsolute(opts.config) ? opts.config : join(process.cwd(), opts.config);
  let raw;
  try {
    raw = readFileSync(configPath, "utf8");
  } catch {
    throw new GateError(`設定ファイルが読めない: ${configPath}`);
  }
  const result = specTag({ cwd, config: parseConfig(raw), issue: opts.issue, dryRun: opts.dryRun });
  process.stdout.write(formatReport(result));
  return result.ok ? 0 : 1;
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
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    process.stdout.write(`# 仕様のタグ: 判定できない\n\n${e instanceof GateError ? e.message : String(e?.stack ?? e)}\n`);
    process.exitCode = 2;
  }
}
