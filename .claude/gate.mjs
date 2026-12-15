#!/usr/bin/env node
// 使い方: node .claude/gate.mjs (--issue <issue番号> | --spec-base <ref>) [--config <path>]
// --issue は、spec/#<issue番号>/<番号> のうち一番大きい番号のタグを基準にする
// dev は、作業ツリーの版ではなくタグの版のこのスクリプトを実行する（.claude/skills/dev/SKILL.md）
// 終了コード: 0 = 合格 / 1 = 不合格 / 2 = 判定できない。2 は合格として扱わない
// 差分は HEAD ではなく作業ツリー（未コミットの変更と追跡外のファイルを含む）と比べる。コミットしていない書き換えも見逃さないため
// 設定は作業ツリーではなく基準（タグ）の版を読む。実装するエージェントが合否の物差しを書き換えても、判定が変わらないようにするため
import { spawnSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";

export class GateError extends Error {}

const OUTPUT_TAIL_LINES = 200;

export const CONFIG_PATH = ".claude/gate.config.json";
// 合否の物差し（ゲート・設定・dev とサブエージェントの定義・フック・権限の設定・CI のワークフロー）。仕様と同じくタグで固定し、変更を改変として扱う。
// 物差しを書き換えて合格させることを防ぐため。ワークフローを含めるのは、PR では PR 側の版のワークフローが動き、書き換えると CI のゲートを外せるため。
// ワイルドカードは使わない（isGatePath が前方一致で判定する）
export const GATE_PATTERNS = [
  ".claude/gate.mjs",
  CONFIG_PATH,
  ".claude/spec-tag.mjs",
  ".claude/block-destructive-commands.mjs",
  ".claude/settings.json",
  ".claude/skills/",
  ".claude/agents/",
  ".github/workflows/",
];

export const isGatePath = (file) => GATE_PATTERNS.some((p) => (p.endsWith("/") ? file.startsWith(p) : file === p));

// 仕様のタグは spec/#<issue番号>/<確定の回数>。確定し直すときは消さずに次の番号を打ち、ゲートは一番大きい番号を基準にする
export const specTagPrefix = (issue) => `refs/tags/spec/#${issue}/`;

export function specTagNumbers(cwd, issue) {
  const prefix = specTagPrefix(issue);
  // for-each-ref のパターンは、末尾の / を付けないと「/ までの前方一致」になり、#1 が #10 に当たらない
  return git(cwd, ["for-each-ref", "--format=%(refname)", prefix.slice(0, -1)])
    .split("\n")
    .filter((r) => r.startsWith(prefix) && /^[1-9]\d*$/.test(r.slice(prefix.length)))
    .map((r) => Number(r.slice(prefix.length)))
    .sort((a, b) => a - b);
}

export function latestSpecTag(cwd, issue) {
  const n = specTagNumbers(cwd, issue).at(-1);
  return n === undefined ? null : `${specTagPrefix(issue)}${n}`;
}

function git(cwd, args) {
  const r = spawnSync("git", ["-c", "core.quotePath=false", "-C", cwd, ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) {
    throw new GateError(`git ${args.join(" ")} が失敗した（終了コード ${r.status}）: ${(r.stderr || "").trim()}`);
  }
  return r.stdout;
}

const splitNul = (s) => s.split("\0").filter((f) => f.length > 0);

// 末尾が `/` のパターンは、そのディレクトリの下のすべてのファイルを表す
const toPathspec = (pattern) => `:(glob)${pattern.endsWith("/") ? `${pattern}**` : pattern}`;

function assertStringArray(value, name, { nonEmpty = false } = {}) {
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string" || v.length === 0)) {
    throw new GateError(`${name} は空でない文字列の配列にする`);
  }
  if (nonEmpty && value.length === 0) throw new GateError(`${name} に 1 つ以上書く`);
}

function assertKeys(obj, allowed, name) {
  if (obj === null || typeof obj !== "object" || Array.isArray(obj)) throw new GateError(`${name} はオブジェクトにする`);
  const unknown = Object.keys(obj).filter((k) => !allowed.includes(k));
  if (unknown.length > 0) throw new GateError(`${name} に未知のキーがある: ${unknown.join(", ")}`);
}

// 未知のキーも誤りにする。キー名の打ち間違いで検査が黙って外れるのを防ぐため
export function parseConfig(raw) {
  let config;
  try {
    config = JSON.parse(raw);
  } catch (e) {
    throw new GateError(`設定ファイルが JSON として読めない: ${e.message}`);
  }
  assertKeys(config, ["specPatterns", "baseRef", "testNaming", "forbiddenPatterns", "checks", "always", "riskRules"], "設定");

  // 空を許すと、保護対象がないまま合格になる
  assertStringArray(config.specPatterns, "specPatterns", { nonEmpty: true });

  const baseRef = config.baseRef ?? "origin/main";
  if (typeof baseRef !== "string" || baseRef.length === 0) throw new GateError("baseRef は空でない文字列にする");

  let testNaming = null;
  if (config.testNaming !== undefined) {
    assertKeys(config.testNaming, ["patterns", "allowed"], "testNaming");
    assertStringArray(config.testNaming.patterns, "testNaming.patterns", { nonEmpty: true });
    assertStringArray(config.testNaming.allowed, "testNaming.allowed", { nonEmpty: true });
    testNaming = config.testNaming;
  }

  const forbiddenPatterns = config.forbiddenPatterns ?? [];
  if (!Array.isArray(forbiddenPatterns)) throw new GateError("forbiddenPatterns は配列にする");
  const forbidden = forbiddenPatterns.map((f, i) => {
    const name = `forbiddenPatterns[${i}]`;
    assertKeys(f, ["paths", "regex", "message"], name);
    assertStringArray(f.paths, `${name}.paths`, { nonEmpty: true });
    if (typeof f.message !== "string" || f.message.length === 0) throw new GateError(`${name}.message は空でない文字列にする`);
    // 空や未指定を許すと new RegExp が空の正規表現になり、すべての行に当たる
    if (typeof f.regex !== "string" || f.regex.length === 0) throw new GateError(`${name}.regex は空でない文字列にする`);
    let re;
    try {
      re = new RegExp(f.regex);
    } catch (e) {
      throw new GateError(`${name}.regex が正規表現として読めない: ${e.message}`);
    }
    return { paths: f.paths, regex: re, message: f.message };
  });

  if (config.checks === null || typeof config.checks !== "object" || Array.isArray(config.checks)) {
    throw new GateError("checks は「名前: コマンド」のオブジェクトにする");
  }
  for (const [name, command] of Object.entries(config.checks)) {
    if (typeof command !== "string" || command.length === 0) throw new GateError(`checks.${name} は空でないコマンドの文字列にする`);
  }
  const known = (names, where) => {
    const missing = names.filter((n) => !Object.hasOwn(config.checks, n));
    if (missing.length > 0) throw new GateError(`${where} に checks で定義していない名前がある: ${missing.join(", ")}`);
  };

  assertStringArray(config.always, "always", { nonEmpty: true });
  known(config.always, "always");

  const riskRules = config.riskRules ?? [];
  if (!Array.isArray(riskRules)) throw new GateError("riskRules は配列にする");
  riskRules.forEach((r, i) => {
    const name = `riskRules[${i}]`;
    assertKeys(r, ["paths", "require"], name);
    assertStringArray(r.paths, `${name}.paths`, { nonEmpty: true });
    assertStringArray(r.require, `${name}.require`, { nonEmpty: true });
    known(r.require, `${name}.require`);
  });

  return { specPatterns: config.specPatterns, baseRef, testNaming, forbidden, checks: config.checks, always: config.always, riskRules };
}

function resolveCommit(cwd, ref, hint) {
  const r = spawnSync("git", ["-C", cwd, "rev-parse", "--verify", "--quiet", `${ref}^{commit}`], { encoding: "utf8" });
  if (r.status !== 0) throw new GateError(`${ref} が見つからない。${hint}`);
  return r.stdout.trim();
}

export function changedFiles(cwd, base, patterns) {
  const specs = patterns.map(toPathspec);
  // --no-renames: 保護対象の外へ移動したときも、移動元を変更として出すため
  const tracked = splitNul(git(cwd, ["diff", "--name-only", "-z", "--no-renames", base, "--", ...specs]));
  const untracked = splitNul(git(cwd, ["ls-files", "--others", "--exclude-standard", "-z", "--", ...specs]));
  return [...new Set([...tracked, ...untracked])].sort();
}

function addedLines(cwd, base, patterns) {
  const specs = patterns.map(toPathspec);
  const result = [];
  const diff = git(cwd, ["diff", "-U0", "--no-renames", "--no-color", "--no-ext-diff", base, "--", ...specs]);
  let file = null;
  let line = 0;
  // hunk の中では、内容が `++ x` の追加行も `+++ x` になり、見出しと区別できない
  let inHunk = false;
  for (const l of diff.split("\n")) {
    if (l.startsWith("diff --git ")) {
      inHunk = false;
    } else if (!inHunk && l.startsWith("+++ ")) {
      file = l === "+++ /dev/null" ? null : l.slice(6);
    } else if (l.startsWith("@@")) {
      inHunk = true;
      const m = /\+(\d+)/.exec(l);
      line = m ? Number(m[1]) : 0;
    } else if (inHunk && l.startsWith("+") && file !== null) {
      result.push({ file, line, text: l.slice(1) });
      line++;
    }
  }
  for (const f of splitNul(git(cwd, ["ls-files", "--others", "--exclude-standard", "-z", "--", ...specs]))) {
    const content = readFileSync(join(cwd, f), "utf8");
    if (content.includes("\0")) continue;
    content.split("\n").forEach((text, i) => result.push({ file: f, line: i + 1, text }));
  }
  return result;
}

// ファイルがない版は null
function blobAt(cwd, commit, file) {
  const r = spawnSync("git", ["-C", cwd, "rev-parse", "--verify", "--quiet", `${commit}:${file}`], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : null;
}

function blobInWorkTree(cwd, file) {
  if (!fileExists(cwd, file)) return null;
  return git(cwd, ["hash-object", "--", file]).trim();
}

// 仕様のファイルのあるべき版: このブランチがタグまでに変えたファイル（T と F が違う）はタグの版、
// 変えていないファイルは取り込んだ main の版（M）。main の取り込みで入った変更を改変として扱わず、
// main の変更を元に戻す書き換えは改変として見つけるため。main を取り込む前は M = F なので、タグとの比較と同じになる
// このブランチと main の両方が別々に変えたファイル（T・F・M がすべて違う）は、合意した版がなく、あるべき版を機械では決められない。
// 作業ツリーの版によらず overlapped として返し、仕様の確定をやり直させる
function inspectSpecFiles(cwd, { tag, fork, mergedMain, patterns }) {
  const fromMain = splitNul(git(cwd, ["diff", "--name-only", "-z", "--no-renames", fork, mergedMain, "--", ...patterns.map(toPathspec)]));
  const candidates = [...new Set([...changedFiles(cwd, tag, patterns), ...fromMain])].sort();
  const tampered = [];
  const overlapped = [];
  for (const f of candidates) {
    const t = blobAt(cwd, tag, f);
    const fk = blobAt(cwd, fork, f);
    const m = blobAt(cwd, mergedMain, f);
    if (t !== fk && m !== fk && m !== t) {
      overlapped.push(f);
      continue;
    }
    if (blobInWorkTree(cwd, f) !== (t === fk ? m : t)) tampered.push(f);
  }
  return { tampered, overlapped };
}

function checkSpec(cwd, specBase) {
  const { tampered, overlapped } = inspectSpecFiles(cwd, {
    tag: specBase.commit,
    fork: specBase.fork,
    mergedMain: specBase.mergedMain,
    patterns: specBase.patterns,
  });
  const lines = [`基準: ${specBase.label}`];
  if (overlapped.length > 0) {
    lines.push(
      "このブランチ（タグまで）と取り込んだ main の両方が、別々に変更した仕様のファイルがある。合意した版がないため、機械では判定できない:",
      ...overlapped.map((f) => `- ${f}`),
      "直し方: ステップ 2 に戻り、取り込んだ main の変更を含めて仕様を確定し直す（タグを打ち直す）。どちらかの版に戻すと、もう一方の変更が消えるため、ファイルは戻さない",
    );
  }
  if (tampered.length === 0) return { title: "仕様の改変チェック", ok: overlapped.length === 0, touched: tampered, lines };
  return {
    title: "仕様の改変チェック",
    ok: false,
    touched: tampered,
    lines: [
      ...lines,
      `仕様（specPatterns）か、合否の物差し（${GATE_PATTERNS.join("・")}）のファイルが、基準より後に変更されている:`,
      ...tampered.map((f) => `- ${f}`),
      `直し方: 変更を元に戻す（このブランチが仕様として足した・変えたファイルは \`git checkout ${specBase.ref} -- <ファイル>\`、それ以外は取り込んだ main の版 \`git checkout ${specBase.mergedMain.slice(0, 7)} -- <ファイル>\`。どちらにもないファイルは削除する）。仕様を変える必要があるなら、実装を止めてステップ 2 に戻る`,
    ],
  };
}

function checkTestNaming(cwd, base, testNaming) {
  const title = "テストの命名";
  if (testNaming === null) return { title, ok: true, lines: ["testNaming が未設定のため対象外"] };
  const candidates = changedFiles(cwd, base, testNaming.patterns);
  const allowed = new Set(changedFiles(cwd, base, testNaming.allowed));
  const bad = candidates.filter((f) => !allowed.has(f) && fileExists(cwd, f));
  if (bad.length === 0) return { title, ok: true, lines: [] };
  return {
    title,
    ok: false,
    lines: [
      `次のテストファイルが、許可された名前（${testNaming.allowed.join("・")}）のどれにも当たらない:`,
      ...bad.map((f) => `- ${f}`),
      "直し方: テストの種類に合わせて、許可された名前に変える",
    ],
  };
}

function fileExists(cwd, f) {
  try {
    readFileSync(join(cwd, f));
    return true;
  } catch {
    return false;
  }
}

function checkForbidden(cwd, base, forbidden) {
  const title = "禁止パターン";
  if (forbidden.length === 0) return { title, ok: true, lines: ["forbiddenPatterns が未設定のため対象外"] };
  const hits = [];
  for (const f of forbidden) {
    for (const added of addedLines(cwd, base, f.paths)) {
      if (f.regex.test(added.text)) hits.push(`- ${added.file}:${added.line} \`${added.text.trim()}\` — ${f.message}`);
    }
  }
  if (hits.length === 0) return { title, ok: true, lines: [] };
  return { title, ok: false, lines: ["追加した行に、禁止されたパターンがある:", ...hits, "直し方: 各行の説明に従って、その行を消すか書き換える"] };
}

export function requiredChecks(cwd, base, config) {
  const names = [...config.always];
  const reasons = {};
  for (const rule of config.riskRules) {
    const hit = changedFiles(cwd, base, rule.paths);
    if (hit.length === 0) continue;
    for (const name of rule.require) {
      if (!names.includes(name)) names.push(name);
      reasons[name] ??= hit[0];
    }
  }
  return { names, reasons };
}

function tail(output) {
  const lines = output.replace(/\n$/, "").split("\n");
  if (lines.length <= OUTPUT_TAIL_LINES) return lines.join("\n");
  return [`（先頭の ${lines.length - OUTPUT_TAIL_LINES} 行を省略）`, ...lines.slice(-OUTPUT_TAIL_LINES)].join("\n");
}

function runChecks(cwd, config, required, skipReason) {
  const results = [];
  let failed = false;
  for (const name of required.names) {
    const command = config.checks[name];
    const why = required.reasons[name] ? `（${required.reasons[name]} の変更で必須）` : "";
    if (failed || skipReason !== undefined) {
      results.push({ title: `${name}${why}`, ok: false, skipped: true, lines: [`\`${command}\``, `未実行（${skipReason ?? "前のコマンドが不合格のため"}）`] });
      continue;
    }
    const r = spawnSync(command, { cwd, shell: true, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
    const ok = r.status === 0;
    const lines = [`\`${command}\``];
    if (!ok) {
      failed = true;
      const status = r.error ? `起動できない: ${r.error.message}` : r.signal ? `シグナル ${r.signal}` : `終了コード ${r.status}`;
      lines.push(`不合格（${status}）`, "```", tail(`${r.stdout ?? ""}${r.stderr ?? ""}`), "```", "直し方: 上の出力のエラーを直す");
    }
    results.push({ title: `${name}${why}`, ok, lines });
  }
  return results;
}

const SPEC_REF_HINT = "仕様が確定していない（ステップ 3 の承認として人間がタグを打つ）か、--spec-base の指定が誤っている";

export function readConfigAt(cwd, specRef) {
  resolveCommit(cwd, specRef, SPEC_REF_HINT);
  const r = spawnSync("git", ["-C", cwd, "show", `${specRef}:${CONFIG_PATH}`], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw new GateError(`${specRef} に ${CONFIG_PATH} がない。設定は基準の版を読む`);
  return r.stdout;
}

export function runGate({ cwd, config, specRef }) {
  const specCommit = resolveCommit(cwd, specRef, SPEC_REF_HINT);
  const baseRefCommit = resolveCommit(cwd, config.baseRef, "baseRef を確かめる（事前に git fetch が必要なことがある）");
  const baseCommit = git(cwd, ["merge-base", baseRefCommit, "HEAD"]).trim();
  const forkCommit = git(cwd, ["merge-base", specCommit, baseRefCommit]).trim();

  const spec = checkSpec(cwd, {
    ref: specRef,
    commit: specCommit,
    fork: forkCommit,
    mergedMain: baseCommit,
    label: `${specRef}（${specCommit.slice(0, 7)}）`,
    patterns: [...config.specPatterns, ...GATE_PATTERNS],
  });
  const staticResults = [spec, checkTestNaming(cwd, baseCommit, config.testNaming), checkForbidden(cwd, baseCommit, config.forbidden)];
  const gateTouched = spec.touched.filter(isGatePath);
  const skipReason = gateTouched.length > 0 ? `合否の物差し（${gateTouched.join("・")}）が変更されているため` : undefined;
  const commandResults = runChecks(cwd, config, requiredChecks(cwd, baseCommit, config), skipReason);
  const ok = [...staticResults, ...commandResults].every((r) => r.ok);
  return { ok, staticResults, commandResults };
}

export function formatReport({ ok, staticResults, commandResults }) {
  const mark = (r) => (r.skipped ? "未実行" : r.ok ? "合格" : "不合格");
  const out = [`# ゲート: ${ok ? "合格" : "不合格"}`, ""];
  for (const r of staticResults) {
    out.push(`## ${r.title}: ${mark(r)}`, ...r.lines, "");
  }
  out.push("## コマンド", "");
  for (const r of commandResults) {
    out.push(`### ${r.title}: ${mark(r)}`, ...r.lines, "");
  }
  return out.join("\n").replace(/\n+$/, "\n");
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (!["--issue", "--spec-base", "--config"].includes(key)) throw new GateError(`未知の引数: ${key}`);
    if (argv[i + 1] === undefined) throw new GateError(`${key} に値がない`);
    opts[key.slice(2)] = argv[++i];
  }
  if ((opts.issue === undefined) === (opts["spec-base"] === undefined)) {
    throw new GateError("--issue <issue番号> と --spec-base <ref> のどちらか 1 つを指定する");
  }
  if (opts.issue !== undefined && !/^[1-9]\d*$/.test(opts.issue)) throw new GateError(`--issue は issue 番号にする: ${opts.issue}`);
  return opts;
}

function main(argv) {
  const opts = parseArgs(argv);
  const cwd = git(process.cwd(), ["rev-parse", "--show-toplevel"]).trim();
  let specRef = opts["spec-base"];
  if (opts.issue !== undefined) {
    specRef = latestSpecTag(cwd, opts.issue);
    if (specRef === null) throw new GateError(`${specTagPrefix(opts.issue)}<番号> のタグがない。${SPEC_REF_HINT}`);
  }
  let raw;
  if (opts.config === undefined) {
    raw = readConfigAt(cwd, specRef);
  } else {
    const configPath = isAbsolute(opts.config) ? opts.config : join(process.cwd(), opts.config);
    try {
      raw = readFileSync(configPath, "utf8");
    } catch {
      throw new GateError(`設定ファイルが読めない: ${configPath}`);
    }
  }
  const config = parseConfig(raw);
  const result = runGate({ cwd, config, specRef });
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
    process.stdout.write(`# ゲート: 判定できない\n\n${e instanceof GateError ? e.message : String(e?.stack ?? e)}\n`);
    process.exitCode = 2;
  }
}
