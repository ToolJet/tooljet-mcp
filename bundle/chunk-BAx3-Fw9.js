import { createRequire } from "node:module";
import { f as isCodeModeApp, r as readVersionForWrite, s as sameVersionId, m as browserUserQueryProblems, n as paintsDarkCanvasInLightMode, o as nodeCatalog, q as validateGraph, t as specSchema, u as compileGraph, w as assertWorkflowJavaScript, x as controlFlowEdges, y as humanConfigurationErrors } from "./chunk-BiXnUezp.js";
import { T as ToolJetHttpError } from "./chunk-Dh_g7-nD.js";
import { z as savedComponentLibrary, y as checkedLibrarySelection, k as defaultPack, C as COMPONENT_PACK_DESCRIPTION } from "./chunk-CsxxHoO_.js";
import { ax as external_exports, aC as fail, aE as ok, aM as exposeActions } from "./chunk-9sDKCyAw.js";
import { ee as currentBranchId } from "./chunk-BdxYHsOJ.js";
import { execFile, spawn, execFileSync } from "node:child_process";
import { promisify, isDeepStrictEqual } from "node:util";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, existsSync, mkdirSync, writeFileSync, readFileSync, statSync, readdirSync, renameSync, lstatSync, cpSync, symlinkSync, realpathSync, utimesSync, openSync, closeSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { resolve, dirname, join, relative, sep, basename, isAbsolute } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { e as normalizeQueryOptions, n as normalizeToolJetDbSqlMode, f as normalizeQueryToggles, v as validateQueryOptions, i as issueMessages } from "./chunk-CMwv4BiO.js";
createRequire(import.meta.url);
var positive = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
};
var MAX_SLOT_AGE_MS = 10 * 6e4;
var POLL_MS = 250;
var alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
};
var stale = (file) => {
  try {
    if (Date.now() - statSync(file).mtimeMs > MAX_SLOT_AGE_MS)
      return true;
    return !alive(Number(readFileSync(file, "utf8")));
  } catch {
    return false;
  }
};
var take = (dir, prefix, limit) => {
  for (let i = 0; i < limit; i++) {
    const file = join(dir, `${prefix}-${i}`);
    if (existsSync(file) && stale(file))
      rmSync(file, { force: true });
    try {
      const fd = openSync(file, "wx");
      writeFileSync(fd, String(process.pid));
      closeSync(fd);
      return file;
    } catch {
    }
  }
  return void 0;
};
var BuildCapacityError = class extends Error {
};
async function withBuildSlot(root2, workspaceId, work) {
  const dir = join(root2, ".slots");
  mkdirSync(dir, { recursive: true });
  const globalLimit = positive("MCP_CODE_BUILD_MAX_GLOBAL", 6);
  const workspaceLimit = positive("MCP_CODE_BUILD_MAX_WORKSPACE", 3);
  const deadline = Date.now() + positive("MCP_CODE_BUILD_WAIT_MS", 18e4);
  const release = [];
  try {
    for (; ; ) {
      const mine = take(dir, `ws-${workspaceId}`, workspaceLimit);
      const shared = mine && take(dir, "global", globalLimit);
      if (mine && shared) {
        release.push(mine, shared);
        break;
      }
      if (mine)
        rmSync(mine, { force: true });
      if (Date.now() >= deadline)
        throw new BuildCapacityError("Too many builds are running on this server right now. Try again in a minute.");
      await new Promise((resolve5) => setTimeout(resolve5, POLL_MS));
    }
    return await work();
  } finally {
    for (const file of release)
      rmSync(file, { force: true });
  }
}
async function withTestSlot(root2, work) {
  const dir = join(root2, ".slots");
  mkdirSync(dir, { recursive: true });
  const slot = take(dir, "test", positive("MCP_APP_TEST_MAX_LOCAL_RUNS", 2));
  if (!slot)
    return void 0;
  try {
    return await work();
  } finally {
    rmSync(slot, { force: true });
  }
}
async function withServiceTestSlot(root2, workspaceId, work) {
  const dir = join(root2, ".slots");
  mkdirSync(dir, { recursive: true });
  const mine = take(dir, `service-test-ws-${workspaceId}`, positive("MCP_APP_TEST_MAX_SERVICE_WORKSPACE", 3));
  if (!mine)
    return void 0;
  const shared = take(dir, "service-test", positive("MCP_APP_TEST_MAX_SERVICE_GLOBAL", 10));
  if (!shared) {
    rmSync(mine, { force: true });
    return void 0;
  }
  try {
    return await work();
  } finally {
    rmSync(mine, { force: true });
    rmSync(shared, { force: true });
  }
}
var LAST_USED = ".tooljet-last-used";
var CLEAN_MARKER = ".last-cleanup";
var HOME_PREFIX = "tj-code-home-";
function touchProject(dir) {
  const file = join(dir, LAST_USED);
  const now = /* @__PURE__ */ new Date();
  try {
    utimesSync(file, now, now);
  } catch {
    try {
      writeFileSync(file, "");
    } catch {
    }
  }
}
var lastUsed = (dir) => {
  for (const name of [LAST_USED, "app.json"]) {
    try {
      return statSync(join(dir, name)).mtimeMs;
    } catch {
    }
  }
  return statSync(dir).mtimeMs;
};
function cleanOldProjects(root2) {
  const days = Number(process.env.MCP_CODE_PROJECT_TTL_DAYS ?? 14);
  if (!(days > 0) || !existsSync(root2))
    return;
  const marker = join(root2, CLEAN_MARKER);
  try {
    if (Date.now() - statSync(marker).mtimeMs < 36e5)
      return;
  } catch {
  }
  writeFileSync(marker, "");
  const oldest = Date.now() - days * 864e5;
  const isProject = (dir) => existsSync(join(dir, "app.json"));
  const projects = (dir, depth) => {
    if (isProject(dir))
      return [dir];
    if (depth === 0)
      return [];
    return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".")).flatMap((e) => projects(join(dir, e.name), depth - 1));
  };
  for (const entry of readdirSync(root2, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith("."))
      continue;
    const dir = join(root2, entry.name);
    for (const project of projects(dir, entry.name.startsWith("d_") ? 2 : 1)) {
      if (lastUsed(project) < oldest)
        rmSync(project, { recursive: true, force: true });
    }
  }
  for (const entry of readdirSync(tmpdir(), { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith(HOME_PREFIX))
      continue;
    const dir = join(tmpdir(), entry.name);
    if (Date.now() - statSync(dir).mtimeMs > 864e5)
      rmSync(dir, { recursive: true, force: true });
  }
}
var CLI_HOME_PREFIX = HOME_PREFIX;
var TS_LINE = /^(\S+?):(\d+):(\d+) - error (TS\d+): (.*)$/;
var ESBUILD_LINE = /^(\S+?):(\d+):(\d+): ERROR: (.*)$/;
var CSS_IN_PLUGIN = /^\[plugin: [\w-]+\] (?:.*\/frontend\/)?(\S+?\.css):(\d+):(\d+): (.*)$/;
var MAX_MESSAGE = 300;
var clipText = (text2, max) => text2.length > max ? `${text2.slice(0, max)}...` : text2;
var inFrontend = (file) => file.startsWith("frontend/") ? file : `frontend/${file}`;
function fixFor(code, message) {
  if (/custom-component-sdk/.test(message) && /Cannot find module|Could not resolve/.test(message))
    return "the SDK's types are missing on this server, not in the code: never declare the module yourself; build again";
  if (/Cannot find module '\.{1,2}\/|Could not resolve "\.{1,2}\//.test(message))
    return "no such file: write it (files: [{ path, content }]) or correct the path";
  if (/Could not resolve "@tooljet\//.test(message))
    return "no such package: the SDK is @tooljet/custom-component-sdk, and data comes from ../tooljet.gen (useAppQuery)";
  if (/has no exported member|No matching export/.test(message))
    return "export that name from the file it is imported from, or import a name the file exports";
  if (code === "TS7006")
    return "give the parameter a type, or type the list it comes from (a Row type from tooljet.gen)";
  if (/'QueryError' is not assignable to type 'ReactNode'/.test(message))
    return "render error.message, not the error";
  if (/LucideIcon/.test(message))
    return "type the icon prop as LucideIcon: import type { LucideIcon } from 'lucide-react'";
  if (/\.data' is possibly 'undefined'/.test(message))
    return "data is undefined until the first run: const rows = q.data ?? []";
  if (code === "TS18047" || /'null' is not assignable/.test(message))
    return "a nullable column is T | null in its Row type: check for null, or use ?? ''";
  if (code === "TS2339" && /on type '\{|Row(\[\])?'/.test(message))
    return "not a field of this row: use only the fields its Row type in tooljet.gen lists";
  if (/has already been declared|Duplicate identifier|Cannot redeclare/.test(message))
    return "remove one of the two declarations";
  if (code === "CSS" && /Unknown word/.test(message))
    return "a stray */ or an unclosed comment or rule";
  return void 0;
}
var routeFix = (p) => !p.fix && p.code === "TS2345" && /routePath\(/.test(p.source ?? "") ? { ...p, fix: "add the route to app.json's routes (the build refreshes ROUTES), or use an id it has" } : p;
function parseBuildProblems(output) {
  const lines = output.split("\n");
  const problems = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const ts = TS_LINE.exec(line);
    if (ts) {
      const message = [ts[5]];
      let j = i + 1;
      while (j < lines.length && lines[j].trim() && !TS_LINE.test(lines[j].trim()) && !/^\d+ /.test(lines[j].trim())) {
        message.push(lines[j].trim());
        j++;
      }
      while (j < lines.length && !lines[j].trim())
        j++;
      const code = new RegExp(`^${ts[2]} (.*)$`).exec(lines[j]?.trim() ?? "");
      problems.push({
        at: `${inFrontend(ts[1])}:${ts[2]}:${ts[3]}`,
        code: ts[4],
        message: clipText(message.slice(0, 3).join(" / "), MAX_MESSAGE),
        ...code ? { source: clipText(code[1].trim(), 160) } : {}
      });
      continue;
    }
    const es = ESBUILD_LINE.exec(line);
    if (es) {
      const css = CSS_IN_PLUGIN.exec(es[4]);
      problems.push(css ? { at: `${inFrontend(css[1])}:${css[2]}:${css[3]}`, code: "CSS", message: clipText(css[4], MAX_MESSAGE) } : { at: `${inFrontend(es[1])}:${es[2]}:${es[3]}`, code: "ESBUILD", message: clipText(es[4], MAX_MESSAGE) });
    }
  }
  return problems.map((p) => routeFix({ ...p, ...fixFor(p.code, p.message) ? { fix: fixFor(p.code, p.message) } : {} }));
}
var fromChecked = (p) => routeFix({
  at: `${inFrontend(p.file)}:${p.line}:${p.column}`,
  code: p.code,
  message: clipText(p.message.split("\n").slice(0, 3).map((l) => l.trim()).join(" / "), MAX_MESSAGE),
  ...p.source ? { source: p.source } : {},
  ...fixFor(p.code, p.message) ? { fix: fixFor(p.code, p.message) } : {}
});
function formatProblems(problems, max = 40) {
  const groups = /* @__PURE__ */ new Map();
  for (const p of problems) {
    const file = p.at.replace(/:\d+:\d+$/, "");
    const key = `${file}\0${p.code}\0${p.message}`;
    const group = groups.get(key);
    if (group)
      group.at.push(p.at.slice(file.length));
    else
      groups.set(key, { first: p, at: [p.at] });
  }
  const lines = [...groups.values()].map(({ first, at }) => [`${at.join(", ")} ${first.code} ${first.message}`, first.source && `code: ${first.source}`, first.fix && `fix: ${first.fix}`].filter(Boolean).join(" | "));
  return lines.length > max ? [...lines.slice(0, max), `... and ${lines.length - max} more`] : lines;
}
function buildSummary(output) {
  const lines = output.split("\n").map((l) => l.trimEnd());
  const keep = lines.filter((l) => /^\s*(✗|✓|⚠)/.test(l) || /Build completed in/.test(l));
  return keep.join("\n");
}
var MAX_RESULTS_PER_FILE = 1e3;
var RUN_STATUSES = ["passed", "failed", "no_tests", "error", "timeout", "runner_unavailable"];
var TEST_STATUSES = ["passed", "failed", "skipped"];
var text = (value, max) => typeof value === "string" ? value.slice(0, max) : void 0;
var readResult = (item) => {
  const t = item ?? {};
  const name = text(t.name, 1e3);
  if (name === void 0 || !TEST_STATUSES.includes(t.status))
    return void 0;
  const error = t.error && typeof t.error === "object" ? t.error : void 0;
  const message = text(error?.message, 4e3);
  const stack = text(error?.stack, 4e3);
  return {
    name,
    status: t.status,
    durationMs: typeof t.durationMs === "number" && Number.isFinite(t.durationMs) ? t.durationMs : 0,
    ...message !== void 0 ? { error: { message, ...stack !== void 0 ? { stack } : {} } } : {}
  };
};
var MAX_TEST_RESULTS = 1e3;
function boundTestResults(all) {
  if (all.length <= MAX_TEST_RESULTS)
    return { tests: all };
  const totals = { passed: 0, failed: 0, skipped: 0 };
  for (const t of all)
    totals[t.status]++;
  const failed = all.filter((t) => t.status === "failed");
  const rest = all.filter((t) => t.status !== "failed");
  return { tests: [...failed, ...rest].slice(0, MAX_TEST_RESULTS), totals, truncated: true };
}
function readTestRun(value) {
  if (!value || typeof value !== "object")
    return void 0;
  const run3 = value;
  if (!RUN_STATUSES.includes(run3.status) || !Array.isArray(run3.tests))
    return void 0;
  const all = [];
  for (const item of run3.tests) {
    const file = text(item?.file, 500);
    const result = readResult(item);
    if (file === void 0 || !result)
      return void 0;
    all.push({ file, ...result });
  }
  const blockedRequests = (Array.isArray(run3.blockedRequests) ? run3.blockedRequests : []).slice(0, 200).map((url) => text(url, 500)).filter((url) => url !== void 0);
  const error = text(run3.error, 4e3);
  return {
    status: run3.status,
    durationMs: typeof run3.durationMs === "number" && Number.isFinite(run3.durationMs) ? run3.durationMs : 0,
    ...boundTestResults(all),
    blockedRequests,
    ...error !== void 0 ? { error } : {}
  };
}
function readFileRun(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return void 0;
  const run3 = value;
  if (!Array.isArray(run3.results) || run3.results.length > MAX_RESULTS_PER_FILE)
    return void 0;
  const results = [];
  for (const item of run3.results) {
    const result = readResult(item);
    if (!result)
      return void 0;
    results.push(result);
  }
  const blockedRequests = (Array.isArray(run3.blockedRequests) ? run3.blockedRequests : []).slice(0, 200).map((url) => text(url, 500)).filter((url) => url !== void 0);
  const loadError = text(run3.loadError, 4e3);
  return { results, blockedRequests, ...loadError !== void 0 ? { loadError } : {} };
}
var run = promisify(execFile);
var buildServiceUrl = () => process.env.MCP_CODE_BUILD_WORKER_URL?.trim().replace(/\/+$/, "") || void 0;
var POLL_MS2 = Number(process.env.MCP_CODE_BUILD_WORKER_POLL_MS ?? 1500);
var buildDeadlineMs = () => Number(process.env.MCP_CODE_BUILD_WORKER_TIMEOUT_MS ?? 10 * 6e4);
var testDeadlineMs = () => Number(process.env.MCP_CODE_BUILD_WORKER_TEST_TIMEOUT_MS ?? 5 * 6e4);
var strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");
async function packProject(dir) {
  const { stdout } = await run("tar", ["-czf", "-", "--exclude=node_modules", "--exclude=frontend/dist", "-C", dir, "app.json", "frontend"], { encoding: "buffer", maxBuffer: 64 * 1024 * 1024, env: { PATH: process.env.PATH ?? "/usr/bin:/bin", COPYFILE_DISABLE: "1" } });
  return stdout;
}
var maxResponseBytes = () => Number(process.env.MCP_CODE_BUILD_WORKER_MAX_RESPONSE_BYTES) || 64 * 1024 * 1024;
var ResponseTooLargeError = class extends Error {
  constructor(maxBytes) {
    super(`the build service's reply was larger than ${Math.round(maxBytes / 1024)} KB`);
  }
};
async function readCappedText(res, maxBytes) {
  if (Number(res.headers.get("content-length")) > maxBytes) {
    await res.body?.cancel().catch(() => void 0);
    throw new ResponseTooLargeError(maxBytes);
  }
  if (!res.body)
    return "";
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (; ; ) {
    const { done, value } = await reader.read();
    if (done)
      break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => void 0);
      throw new ResponseTooLargeError(maxBytes);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
async function runJob(dir, query, noun, limitMs, fetchImpl) {
  const base = buildServiceUrl();
  if (!base)
    throw new Error("MCP_CODE_BUILD_WORKER_URL is not set");
  const headers = { authorization: `Bearer ${process.env.MCP_CODE_BUILD_WORKER_TOKEN ?? ""}` };
  const deadline = Date.now() + limitMs;
  const bounded = (init = {}) => ({ ...init, signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())) });
  const late = `the ${noun} did not finish in ${Math.max(1, Math.round(limitMs / 6e4))} minutes`;
  const failed = (error) => {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return { failure: timedOut ? late : error instanceof Error ? error.message : String(error), late: timedOut };
  };
  let id;
  try {
    const body = await packProject(dir);
    const res = await fetchImpl(`${base}/jobs?${query}`, bounded({ method: "POST", headers: { ...headers, "content-type": "application/gzip" }, body: new Uint8Array(body) }));
    if (res.status !== 202)
      return { failure: `HTTP ${res.status} ${(await readCappedText(res, 4096).catch(() => "")).trim().slice(0, 200)}`, late: false };
    id = JSON.parse(await readCappedText(res, 4096)).id;
  } catch (error) {
    return failed(error);
  }
  try {
    for (; ; ) {
      const res = await fetchImpl(`${base}/jobs/${id}`, bounded({ headers }));
      if (!res.ok)
        return { failure: `HTTP ${res.status} reading ${noun} ${id}`, late: false };
      const job = JSON.parse(await readCappedText(res, maxResponseBytes()));
      if (job.status === "done" || job.status === "failed")
        return { job };
      if (Date.now() + POLL_MS2 > deadline)
        return { failure: `${noun} ${id}: ${late}`, late: true };
      await new Promise((resolve5) => setTimeout(resolve5, POLL_MS2));
    }
  } catch (error) {
    return failed(error);
  } finally {
    void fetchImpl(`${base}/jobs/${id}`, { method: "DELETE", headers }).catch(() => void 0);
  }
}
var jobOutput = (job) => strip([job.output ?? "", job.error ? `
${job.error}` : ""].join("")).trim();
async function buildInService(dir, env, fetchImpl = fetch) {
  const started = Date.now();
  const outcome = await runJob(dir, `env=${env}`, "build", buildDeadlineMs(), fetchImpl);
  if ("failure" in outcome) {
    return {
      code: 1,
      ms: Date.now() - started,
      output: `The build service could not build this app (${outcome.failure}). Nothing was built here: try the build again in a minute.`
    };
  }
  const { job } = outcome;
  const output = jobOutput(job);
  const location = [job.location?.CLOUDFLARE_REGION, job.location?.CLOUDFLARE_LOCATION].filter(Boolean).join(" ") || void 0;
  const failedCode = job.exitCode && job.exitCode > 0 ? job.exitCode : 1;
  if (job.status !== "done" || (job.exitCode ?? 0) !== 0)
    return { code: failedCode, output, location, ms: Date.now() - started };
  const refused = job.bundleTgzBase64 ? writeDist(join(dir, "frontend"), Buffer.from(job.bundleTgzBase64, "base64")) : "the build service sent no bundle";
  if (refused) {
    return { code: failedCode, output: `${output}
${refused}. The previous build was kept; try the build again.`.trim(), location, ms: Date.now() - started };
  }
  return { code: 0, output, location, ms: Date.now() - started };
}
async function runTestsInService(dir, filter, fetchImpl = fetch) {
  const started = Date.now();
  const empty = (status, error) => ({ status, durationMs: Date.now() - started, tests: [], blockedRequests: [], error });
  const query = `kind=test${filter?.length ? `&filter=${encodeURIComponent(JSON.stringify(filter))}` : ""}`;
  const outcome = await runJob(dir, query, "test run", testDeadlineMs(), fetchImpl);
  if ("failure" in outcome) {
    return outcome.late ? empty("timeout", `The tests did not finish in the build service (${outcome.failure}).`) : empty("runner_unavailable", `The build service could not run the tests (${outcome.failure}). Nothing ran here: try again in a minute.`);
  }
  const { job } = outcome;
  if (job.status !== "done" || (job.exitCode ?? 0) !== 0 || job.testRun === void 0) {
    const output = jobOutput(job);
    return empty("error", `The build service could not run the tests${output ? `: ${output.slice(-2e3)}` : ""}`);
  }
  return readTestRun(job.testRun) ?? empty("error", "The build service sent a test result that could not be read");
}
var ENTRY = /^[-d]/;
function irregularEntries(root2, at = root2) {
  return readdirSync(at, { withFileTypes: true }).flatMap((entry) => {
    const full = join(at, entry.name);
    const stat = lstatSync(full);
    if (stat.isDirectory())
      return irregularEntries(root2, full);
    return stat.isFile() ? [] : [full.slice(root2.length + 1)];
  });
}
function writeDist(frontend, tgz) {
  const scratch = mkdtempSync(join(tmpdir(), "tj-dist-"));
  const incoming = mkdtempSync(join(frontend, ".dist-incoming-"));
  try {
    const file = join(scratch, "bundle.tgz");
    writeFileSync(file, tgz);
    let listing;
    try {
      listing = execFileSync("tar", ["-tvzf", file], { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 }).toString();
    } catch {
      return "the bundle from the build service could not be read";
    }
    const lines = listing.split("\n").filter(Boolean);
    const bad = lines.filter((line) => !ENTRY.test(line) || / link to | -> /.test(line));
    if (bad.length)
      return `the bundle from the build service holds ${bad.length} link(s) or special file(s), which are refused (${bad[0].trim().slice(0, 160)})`;
    if (!lines.some((line) => line.startsWith("-")))
      return "the bundle from the build service is empty";
    execFileSync("tar", ["-xzf", file, "-C", incoming, "--no-same-owner"], { stdio: "pipe" });
    const irregular = irregularEntries(incoming);
    if (irregular.length)
      return `the bundle from the build service holds links or special files (${irregular.slice(0, 3).join(", ")}), which are refused`;
    const dist = join(frontend, "dist");
    rmSync(dist, { recursive: true, force: true });
    renameSync(incoming, dist);
    return void 0;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    rmSync(incoming, { recursive: true, force: true });
  }
}
var realpath = (file) => {
  try {
    return realpathSync.native(file);
  } catch {
    const parent = dirname(file);
    return parent === file ? file : join(realpath(parent), basename(file));
  }
};
var isInside = (file, root2) => {
  const rel = relative(root2, file);
  return rel === "" || !rel.startsWith("..") && !isAbsolute(rel);
};
function testConfinement(projectRoot, runtimeDirs) {
  const absolute = resolve(projectRoot);
  return { projectRoot: absolute, roots: [...new Set([absolute, ...runtimeDirs].map((dir) => realpath(resolve(dir))))] };
}
function confinementDenial(confinement, file) {
  const real = realpath(resolve(confinement.projectRoot, file));
  if (confinement.roots.some((root2) => isInside(real, root2)))
    return void 0;
  return "a file outside the project; a test reads only the project and its installed packages.";
}
var confinementPlugin = (confinement) => ({
  name: "tooljet-app-test-confinement",
  setup(build) {
    build.onLoad({ filter: /.*/ }, (args) => {
      if (args.namespace !== "file")
        return void 0;
      const denial = confinementDenial(confinement, args.path);
      return denial ? { errors: [{ text: `Refused to load ${denial}` }] } : void 0;
    });
  }
});
function parseJsonc(text2) {
  let out = "";
  for (let i = 0; i < text2.length; i++) {
    const c = text2[i];
    if (c === '"') {
      const start = i;
      for (i++; i < text2.length && text2[i] !== '"'; i++)
        if (text2[i] === "\\")
          i++;
      out += text2.slice(start, i + 1);
    } else if (c === "/" && text2[i + 1] === "/") {
      while (i < text2.length && text2[i] !== "\n")
        i++;
      out += "\n";
    } else if (c === "/" && text2[i + 1] === "*") {
      const end = text2.indexOf("*/", i + 2);
      i = end < 0 ? text2.length : end + 1;
    } else
      out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}
var isFile = (file) => {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
};
function extendsTarget(confinement, spec, fromDir) {
  const isPath = isAbsolute(spec) || /^\.\.?([\\/]|$)/.test(spec);
  if (!isPath && spec.split(/[\\/]/).some((segment) => segment === "." || segment === "..")) {
    throw new Error(`Refused tsconfig.json: it extends "${spec}", a package path that leaves node_modules.`);
  }
  const candidates = (file) => file.endsWith(".json") ? [file] : [file, `${file}.json`, join(file, "tsconfig.json")];
  const bases = [];
  if (isPath)
    bases.push(resolve(fromDir, spec));
  else
    for (let dir = fromDir; isInside(dir, confinement.projectRoot); dir = dirname(dir))
      bases.push(join(dir, "node_modules", spec));
  for (const base of bases) {
    for (const file of candidates(base)) {
      if (confinementDenial(confinement, file))
        throw new Error(`Refused tsconfig.json: it extends ${confinementDenial(confinement, file)}`);
      if (isFile(file))
        return file;
    }
  }
  return void 0;
}
function readCompilerOptions(confinement, file, seen) {
  if (seen.has(file) || seen.size > 16)
    return {};
  seen.add(file);
  const denial = confinementDenial(confinement, file);
  if (denial)
    throw new Error(`Refused tsconfig.json: it is ${denial}`);
  let config;
  try {
    config = parseJsonc(readFileSync(file, "utf8")) ?? {};
  } catch {
    throw new Error(`${relative(confinement.projectRoot, file)} is not valid JSON.`);
  }
  const specs = (Array.isArray(config.extends) ? config.extends : [config.extends]).filter((s) => typeof s === "string");
  let options = {};
  for (const spec of specs) {
    const target = extendsTarget(confinement, spec, dirname(file));
    if (target)
      options = { ...options, ...readCompilerOptions(confinement, target, seen) };
  }
  const own = { ...config.compilerOptions ?? {} };
  if (typeof own.baseUrl === "string")
    own.baseUrl = resolve(dirname(file), own.baseUrl);
  if (own.paths && typeof own.baseUrl !== "string" && typeof options.baseUrl !== "string")
    own.baseUrl = dirname(file);
  return { ...options, ...own };
}
var PASSED_OPTIONS = ["jsx", "jsxFactory", "jsxFragmentFactory", "jsxImportSource", "experimentalDecorators", "useDefineForClassFields", "verbatimModuleSyntax", "preserveValueImports", "importsNotUsedAsValues", "alwaysStrict"];
function confinedTsconfigRaw(confinement, tsconfigPath) {
  if (!isFile(tsconfigPath))
    return { compilerOptions: {} };
  const options = readCompilerOptions(confinement, tsconfigPath, /* @__PURE__ */ new Set());
  const compilerOptions = {};
  for (const name of PASSED_OPTIONS)
    if (options[name] !== void 0)
      compilerOptions[name] = options[name];
  if (typeof options.baseUrl === "string") {
    const denial = confinementDenial(confinement, options.baseUrl);
    if (denial)
      throw new Error(`Refused tsconfig.json: its baseUrl is ${denial}`);
    compilerOptions.baseUrl = options.baseUrl;
  }
  if (options.paths && typeof options.paths === "object") {
    const base = compilerOptions.baseUrl ?? dirname(tsconfigPath);
    for (const targets of Object.values(options.paths)) {
      for (const target of Array.isArray(targets) ? targets : []) {
        const denial = typeof target === "string" ? confinementDenial(confinement, resolve(base, target.replace(/\*/g, "_"))) : "not a path";
        if (denial)
          throw new Error(`Refused tsconfig.json: a paths target is ${denial}`);
      }
    }
    compilerOptions.paths = options.paths;
    compilerOptions.baseUrl = base;
  }
  return { compilerOptions };
}
var RUNTIME_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "app-test-runtime");
var TEST_FILE = /\.test\.(tsx?|jsx?)$/;
var TESTED_TREE = /^frontend\/(src|styles)\/.+\.(tsx?|jsx?|mjs|cjs|css|json|md|svg|txt)$/;
var sha256 = (text2) => createHash("sha256").update(text2, "utf8").digest("hex");
function testedCodeHash(projectDir2) {
  const files = [];
  const walk = (rel) => {
    const abs = join(projectDir2, rel);
    if (!existsSync(abs))
      return;
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (entry.name === "node_modules")
        continue;
      const child = `${rel}/${entry.name}`;
      if (entry.isDirectory())
        walk(child);
      else if (TESTED_TREE.test(child))
        files.push(child);
    }
  };
  walk("frontend/src");
  walk("frontend/styles");
  if (existsSync(join(projectDir2, "frontend/package.json")))
    files.push("frontend/package.json");
  files.sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  return sha256(files.map((rel) => `${rel}\0${sha256(readFileSync(join(projectDir2, rel), "utf8"))}
`).join(""));
}
var appTestTypesPath = () => join(RUNTIME_DIR, "app-test.d.ts");
var DEFAULT_TIMEOUT_MS = Number(process.env.MCP_APP_TEST_TIMEOUT_MS ?? 5 * 6e4);
var optional = async (specifier) => {
  try {
    return await import(specifier);
  } catch {
    try {
      const path = createRequire(join(RUNTIME_DIR, "index.js")).resolve(specifier);
      return await import(pathToFileURL(path).href);
    } catch {
      return null;
    }
  }
};
function findTestFiles(projectDir2) {
  const src = join(projectDir2, "frontend", "src");
  if (!existsSync(src))
    return [];
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith("."))
        continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory())
        walk(full);
      else if (entry.isFile() && TEST_FILE.test(entry.name))
        out.push(full);
    }
  };
  walk(src);
  return out.sort();
}
var REACT = /^react(-dom)?(\/.*)?$/;
async function bundle(esbuild, projectDir2, testFile) {
  const frontend = join(projectDir2, "frontend");
  const packages = jsdomPackagesDir();
  const confinement = testConfinement(projectDir2, [RUNTIME_DIR, join(frontend, "node_modules"), ...packages ? [packages] : []]);
  let tsconfigRaw;
  try {
    tsconfigRaw = confinedTsconfigRaw(confinement, join(frontend, "tsconfig.json"));
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
  const plugin = {
    name: "tooljet-app-test",
    setup(build) {
      build.onResolve({ filter: /^@tooljet\/custom-component-sdk$/ }, () => ({ path: join(RUNTIME_DIR, "sdk-mock.js") }));
      build.onResolve({ filter: /^@tooljet\/app-test$/ }, () => ({ path: join(RUNTIME_DIR, "app-test.js") }));
      build.onResolve({ filter: REACT }, async (args) => {
        if (args.pluginData?.fromProject)
          return void 0;
        const found = await build.resolve(args.path, { kind: args.kind, resolveDir: frontend, pluginData: { fromProject: true } });
        return found.errors.length ? { errors: found.errors } : { path: found.path };
      });
    }
  };
  try {
    const result = await esbuild.build({
      entryPoints: [testFile],
      bundle: true,
      write: false,
      format: "iife",
      platform: "browser",
      target: "es2022",
      jsx: "automatic",
      sourcemap: false,
      logLevel: "silent",
      absWorkingDir: frontend,
      tsconfigRaw,
      nodePaths: [join(frontend, "node_modules")],
      define: { "process.env.NODE_ENV": '"development"' },
      banner: { js: 'globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.process = globalThis.process || { env: { NODE_ENV: "development" } };' },
      loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl", ".jpg": "dataurl", ".jpeg": "dataurl", ".gif": "dataurl", ".webp": "dataurl", ".woff": "empty", ".woff2": "empty" },
      plugins: [confinementPlugin(confinement), plugin]
    });
    return { code: result.outputFiles[0].text };
  } catch (err) {
    const messages = (err?.errors ?? []).map((e) => `${e.location ? `${e.location.file}:${e.location.line}: ` : ""}${e.text}`);
    return { error: messages.length ? messages.slice(0, 5).join("\n") : String(err?.message ?? err) };
  }
}
var hostedServer = false;
function markHostedServer() {
  hostedServer = true;
}
function hostTestRefusal() {
  if (process.env.MCP_APP_TEST_REQUIRE_SERVICE === "1" || hostedServer && process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED !== "1") {
    return "Tests run only in the build service sandbox here, and it is not configured (MCP_CODE_BUILD_WORKER_URL); nothing ran on this server.";
  }
  return void 0;
}
async function runAppTests(projectDir2, options = {}) {
  const started = Date.now();
  const done = (run3) => ({ ...run3, ...boundTestResults(run3.tests), durationMs: Date.now() - started });
  const refusal = options.unsandboxed ? void 0 : hostTestRefusal();
  if (refusal)
    return done({ status: "runner_unavailable", tests: [], blockedRequests: [], error: refusal });
  const files = findTestFiles(projectDir2);
  if (!files.length)
    return done({ status: "no_tests", tests: [], blockedRequests: [] });
  if (!existsSync(join(projectDir2, "frontend", "node_modules", "react"))) {
    return done({ status: "error", tests: [], blockedRequests: [], error: "The project's dependencies are not installed (frontend/node_modules/react is missing): build the app first." });
  }
  const esbuild = await (options.loadEsbuild ?? (() => optional("esbuild")))();
  if (!esbuild)
    return done({ status: "runner_unavailable", tests: [], blockedRequests: [], error: "esbuild is not installed on the MCP host; the tests cannot run" });
  const fileTimeoutMs = options.fileTimeoutMs ?? Number(process.env.MCP_APP_TEST_FILE_TIMEOUT_MS ?? 6e4);
  const engine = jsdomEngine(fileTimeoutMs, options.unsandboxed === true);
  if ("unavailable" in engine)
    return done({ status: "runner_unavailable", tests: [], blockedRequests: [], error: engine.unavailable });
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const tests = [];
  const blocked = /* @__PURE__ */ new Set();
  let timedOut = false;
  let timer;
  const work = async () => {
    for (const file of files) {
      if (timedOut)
        break;
      const rel = relative(projectDir2, file).split(sep).join("/");
      const picked = options.filter?.length ? options.filter.filter((s) => s.file === rel) : void 0;
      if (picked && !picked.length)
        continue;
      const names = picked?.some((s) => !s.name) ? void 0 : picked?.map((s) => s.name);
      const bundled = await bundle(esbuild, projectDir2, file);
      if ("error" in bundled) {
        tests.push({ file: rel, name: "(file did not compile)", status: "failed", durationMs: 0, error: { message: bundled.error } });
        continue;
      }
      const ran2 = await engine.runFile(bundled.code, names);
      if (ran2.unavailable)
        return { status: "runner_unavailable", tests: [], blockedRequests: [...blocked], error: ran2.unavailable };
      ran2.blockedRequests.forEach((url) => blocked.add(url));
      if (ran2.timedOut) {
        const message = `The test file did not finish in ${Math.round(fileTimeoutMs / 1e3)}s: a test may wait forever or loop.`;
        tests.push({ file: rel, name: "(file timed out)", status: "failed", durationMs: fileTimeoutMs, error: { message } });
        continue;
      }
      if (ran2.outOfMemory) {
        const message = `The test file ran out of memory (${WORKER_HEAP_MB} MB): a test may build up data without end.`;
        tests.push({ file: rel, name: "(file ran out of memory)", status: "failed", durationMs: 0, error: { message } });
        continue;
      }
      if (ran2.loadError !== void 0) {
        tests.push({ file: rel, name: "(file did not load)", status: "failed", durationMs: 0, error: { message: `The test file did not load: ${ran2.loadError}` } });
        continue;
      }
      tests.push(...ran2.results.map((r) => ({ file: rel, ...r })));
    }
    const failed = tests.some((t) => t.status === "failed");
    const ran = tests.some((t) => t.status !== "skipped");
    return { status: failed ? "failed" : ran ? "passed" : "no_tests", tests, blockedRequests: [...blocked] };
  };
  const timeout = new Promise((resolveTimeout) => {
    timer = setTimeout(() => {
      timedOut = true;
      resolveTimeout({ status: "timeout", tests, blockedRequests: [...blocked], error: `The tests did not finish in ${Math.round(timeoutMs / 1e3)}s` });
    }, timeoutMs);
  });
  try {
    return done(await Promise.race([work(), timeout]));
  } finally {
    if (timer)
      clearTimeout(timer);
    engine.stop();
  }
}
var WORKER_HEAP_MB = Number(process.env.MCP_APP_TEST_HEAP_MB ?? 256);
var maxWorkerOutputBytes = () => Number(process.env.MCP_APP_TEST_MAX_OUTPUT_BYTES) || 8 * 1024 * 1024;
var crashed = (message) => ({ results: [], blockedRequests: [], loadError: message });
function workerCommand(names, fileTimeoutMs, unsandboxed) {
  const worker = join(RUNTIME_DIR, "jsdom-worker.mjs");
  const packages = jsdomPackagesDir();
  if (!packages)
    return { unavailable: "jsdom is not installed on the MCP host; the tests cannot run" };
  const node = [
    `--max-old-space-size=${WORKER_HEAP_MB}`,
    "--permission",
    `--allow-fs-read=${worker}`,
    `--allow-fs-read=${join(packages, "*")}`,
    worker,
    ...names?.length ? [JSON.stringify(names)] : []
  ];
  const nsjail = process.env.MCP_APP_TEST_NSJAIL;
  if (nsjail) {
    const seconds = String(Math.ceil(fileTimeoutMs / 1e3));
    const mounts = [.../* @__PURE__ */ new Set([RUNTIME_DIR, packages])].flatMap((dir) => ["--bindmount_ro", `${dir}:${dir}`]);
    return { command: nsjail, args: ["--config", join(RUNTIME_DIR, "nsjail.cfg"), ...mounts, "--time_limit", seconds, "--", process.execPath, ...node] };
  }
  if (unsandboxed || process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED === "1" && !hostTestRefusal())
    return { command: process.execPath, args: node };
  return { unavailable: "The test sandbox (nsjail) is not installed on this server, so the tests cannot run. An admin must install nsjail and set MCP_APP_TEST_NSJAIL." };
}
function jsdomPackagesDir() {
  try {
    const entry = createRequire(join(RUNTIME_DIR, "index.js")).resolve("jsdom");
    const at = entry.lastIndexOf(`${sep}node_modules${sep}`);
    return at === -1 ? void 0 : entry.slice(0, at + `${sep}node_modules`.length);
  } catch {
    return void 0;
  }
}
function jsdomEngine(fileTimeoutMs, unsandboxed) {
  if (!existsSync(join(RUNTIME_DIR, "jsdom-worker.mjs")))
    return { unavailable: "The test runtime is not installed on the MCP host" };
  const probe = workerCommand(void 0, fileTimeoutMs, unsandboxed);
  if ("unavailable" in probe)
    return probe;
  const running = /* @__PURE__ */ new Set();
  return {
    runFile: (code, names) => new Promise((resolveRun) => {
      const cmd = workerCommand(names, fileTimeoutMs, unsandboxed);
      if ("unavailable" in cmd)
        return resolveRun(crashed(cmd.unavailable));
      const env = { PATH: process.env.PATH, TZ: process.env.TZ, LANG: process.env.LANG };
      const child = spawn(cmd.command, cmd.args, { env, stdio: ["pipe", "pipe", "pipe"] });
      running.add(child);
      const maxOutput = maxWorkerOutputBytes();
      let out = "";
      let outBytes = 0;
      let flooded = false;
      let err = "";
      let outOfMemory = false;
      let killed = false;
      child.stdout.setEncoding("utf8").on("data", (chunk) => {
        if (flooded)
          return;
        outBytes += Buffer.byteLength(chunk);
        if (outBytes > maxOutput) {
          flooded = true;
          out = "";
          child.kill("SIGKILL");
          return;
        }
        out += chunk;
      });
      child.stderr.setEncoding("utf8").on("data", (chunk) => {
        if (/heap out of memory|Allocation failed|Fatal process out of memory|Cannot allocate memory/i.test(chunk))
          outOfMemory = true;
        if (err.length < 2e3)
          err += chunk;
      });
      const startedAt = Date.now();
      const killer = setTimeout(() => {
        killed = true;
        child.kill("SIGKILL");
      }, fileTimeoutMs);
      child.on("error", (e) => {
        clearTimeout(killer);
        running.delete(child);
        resolveRun(crashed(`the test worker could not start: ${e.message}`));
      });
      child.on("close", (code2, signal) => {
        clearTimeout(killer);
        running.delete(child);
        if (flooded)
          return resolveRun(crashed(`the test file printed more than ${Math.max(1, Math.round(maxOutput / 1024))} KB, so it was stopped`));
        const line = out.trim().split("\n").pop() ?? "";
        let parsed;
        try {
          parsed = JSON.parse(line);
        } catch {
          parsed = void 0;
        }
        if (parsed !== void 0) {
          const results = parsed?.results;
          if (Array.isArray(results) && results.length > MAX_RESULTS_PER_FILE) {
            return resolveRun(crashed(`the test worker reported more than ${MAX_RESULTS_PER_FILE} results in one file`));
          }
          const read = readFileRun(parsed);
          return resolveRun(read ?? crashed("the test worker reported a result that could not be read"));
        }
        if (/Couldn't launch the child process|clone\(flags=.*failed/.test(err)) {
          return resolveRun({ ...crashed(""), unavailable: "The test sandbox (nsjail) could not start on the MCP host: like RunPy, it needs the container to run with an unconfined seccomp profile" });
        }
        if (killed || Date.now() - startedAt >= fileTimeoutMs - 1e3)
          return resolveRun({ ...crashed(""), timedOut: true });
        if (outOfMemory)
          return resolveRun({ ...crashed(""), outOfMemory: true });
        const detail = err.split("\n").filter((l) => l.trim() && !/^\[[A-Z]\]\[/.test(l)).slice(0, 3).join(" ");
        return resolveRun(crashed(detail || `the test worker exited (${code2 ?? signal})`));
      });
      child.stdin.on("error", () => {
      });
      child.stdin.end(code);
    }),
    stop: () => {
      for (const child of running)
        child.kill("SIGKILL");
    }
  };
}
var DEFAULT_REGISTRY = "https://registry.npmjs.org/";
function realOrNearest(target) {
  let at = target;
  const rest = [];
  for (; ; ) {
    try {
      return join(realpathSync(at), ...rest.reverse());
    } catch {
      const parent = dirname(at);
      if (parent === at)
        return target;
      rest.push(at.slice(parent.length).replace(/^[\\/]+/, ""));
      at = parent;
    }
  }
}
var isInside2 = (base, target) => {
  const rel = relative(base, target);
  return rel === "" || !rel.startsWith("..") && !isAbsolute(rel);
};
function insideProject(dir, path, label = path) {
  const full = resolve(dir, path);
  if (!isInside2(resolve(dir), full))
    throw new Error(`"${label}" is outside the project`);
  const parts = relative(resolve(dir), full).split(sep).filter(Boolean);
  let at = resolve(dir);
  for (const part of parts) {
    at = join(at, part);
    let linked = false;
    try {
      linked = lstatSync(at).isSymbolicLink();
    } catch {
      break;
    }
    if (linked)
      throw new Error(`"${label}" goes through a link (${relative(dir, at).split(sep).join("/")}), which these tools never follow`);
  }
  if (!isInside2(realOrNearest(resolve(dir)), realOrNearest(full)))
    throw new Error(`"${label}" is outside the project`);
  return full;
}
function unstoredSegment(rel) {
  return rel.split("/").find((part) => part === "node_modules" || part.startsWith("."));
}
function unstoredSourceEntries(dir) {
  const found = [];
  const walk = (at) => {
    if (!existsSync(at))
      return;
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const full = join(at, entry.name);
      if (entry.name === "node_modules" || entry.name.startsWith("."))
        found.push(relative(dir, full).split(sep).join("/"));
      else if (entry.isDirectory())
        walk(full);
    }
  };
  walk(join(dir, "frontend", "src"));
  walk(join(dir, "frontend", "styles"));
  return found.sort();
}
function removeUnstoredSource(dir) {
  const found = unstoredSourceEntries(dir);
  for (const rel of found)
    rmSync(join(dir, rel), { recursive: true, force: true });
  return found;
}
var PATH_SPEC = /^(?:\.|~[\\/]|[\\/]|[a-zA-Z]:)/;
var TARBALL = /\.(?:tgz|tar\.gz|tar)$/i;
var REGISTRY_SPEC = /^[A-Za-z0-9.^~<>=*|+ -]*$/;
function nonRegistrySpec(spec) {
  if (typeof spec !== "string")
    return "it is not a version";
  const value = spec.trim();
  if (PATH_SPEC.test(value))
    return "it is a local path";
  if (TARBALL.test(value))
    return "it is a tarball file";
  if (/[:/\\#@]/.test(value))
    return "it is not a registry version (file:, link:, git, URL, GitHub, alias or workspace specs are refused)";
  if (!REGISTRY_SPEC.test(value))
    return "it is not a registry version or range";
  return void 0;
}
var DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];
function configuredRegistry(env = process.env) {
  const raw = env.npm_config_registry || env.NPM_CONFIG_REGISTRY || DEFAULT_REGISTRY;
  return raw.endsWith("/") ? raw : `${raw}/`;
}
function foreignResolved(resolved, registry2 = configuredRegistry()) {
  if (typeof resolved !== "string")
    return "it has no download URL";
  let url;
  let reg;
  try {
    url = new URL(resolved);
    reg = new URL(registry2);
  } catch {
    return `it downloads from "${resolved.slice(0, 120)}", which is not a URL`;
  }
  if (url.username || url.password)
    return "its download URL carries credentials";
  const sameRegistry = url.origin === reg.origin && url.pathname.startsWith(reg.pathname);
  const publicRegistry = url.protocol === "https:" && url.host === "registry.npmjs.org";
  if (!sameRegistry && !publicRegistry)
    return `it downloads from ${url.origin}, not the configured registry (${reg.origin})`;
  if (publicRegistry)
    return void 0;
  if (url.protocol !== "https:" && reg.protocol !== url.protocol)
    return "it downloads over plain http";
  return void 0;
}
function dependencyProblems(dir, registry2 = configuredRegistry()) {
  return [...manifestProblems(dir), ...lockfileProblems(dir, registry2)];
}
function manifestProblems(dir) {
  const problems = [];
  const manifest = insideProject(dir, "frontend/package.json");
  if (!existsSync(manifest))
    return problems;
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(manifest, "utf8"));
  } catch {
    return ["frontend/package.json is not valid JSON"];
  }
  for (const field of DEPENDENCY_FIELDS) {
    const deps = pkg[field];
    if (!deps || typeof deps !== "object")
      continue;
    for (const [name, spec] of Object.entries(deps)) {
      const why = nonRegistrySpec(spec);
      if (why)
        problems.push(`frontend/package.json ${field} "${name}": "${String(spec).slice(0, 120)}": ${why}`);
    }
  }
  if (pkg.workspaces !== void 0)
    problems.push("frontend/package.json declares workspaces, which install other folders");
  for (const field of ["overrides", "resolutions"]) {
    const walk = (value, at) => {
      if (typeof value === "string") {
        const why = value.startsWith("$") ? void 0 : nonRegistrySpec(value);
        if (why)
          problems.push(`frontend/package.json ${field} ${at}: "${value.slice(0, 120)}": ${why}`);
      } else if (value && typeof value === "object") {
        for (const [key, child] of Object.entries(value))
          walk(child, at ? `${at} > ${key}` : key);
      }
    };
    walk(pkg[field], "");
  }
  return problems;
}
function lockfileProblems(dir, registry2 = configuredRegistry()) {
  const problems = [];
  for (const name of ["package-lock.json", "npm-shrinkwrap.json"]) {
    const file = insideProject(dir, `frontend/${name}`);
    if (!existsSync(file))
      continue;
    let lock;
    try {
      lock = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      problems.push(`frontend/${name} is not valid JSON`);
      continue;
    }
    for (const [key, entry] of Object.entries(lock.packages ?? {})) {
      if (key === "")
        continue;
      if (!/^node_modules\/(?:@[^/]+\/)?[^/]+(?:\/node_modules\/(?:@[^/]+\/)?[^/]+)*$/.test(key)) {
        problems.push(`frontend/${name} entry "${key.slice(0, 120)}" is not an installed package (a linked folder)`);
        continue;
      }
      if (entry?.link) {
        problems.push(`frontend/${name} entry "${key.slice(0, 120)}" is a link to a folder`);
        continue;
      }
      const why = entry?.resolved === void 0 ? void 0 : foreignResolved(entry.resolved, registry2);
      if (why)
        problems.push(`frontend/${name} entry "${key.slice(0, 120)}": ${why}`);
    }
    const walkV1 = (deps, at) => {
      for (const [dep, entry] of Object.entries(deps ?? {})) {
        const where = at ? `${at} > ${dep}` : dep;
        const version = typeof entry?.version === "string" ? entry.version : "";
        if (/^(file|link|git|github|http|https):|^\.|\//.test(version))
          problems.push(`frontend/${name} dependency "${where}" is "${version.slice(0, 120)}", not a registry package`);
        else if (entry?.resolved !== void 0) {
          const why = foreignResolved(entry.resolved, registry2);
          if (why)
            problems.push(`frontend/${name} dependency "${where}": ${why}`);
        }
        walkV1(entry?.dependencies, where);
      }
    };
    if (!lock.packages)
      walkV1(lock.dependencies, "");
  }
  return [...new Set(problems)];
}
function dependencyRefusal(dir, what) {
  const problems = dependencyProblems(dir);
  if (!problems.length)
    return void 0;
  return new Error(`${what} was refused: the app's dependencies must all be registry packages from the configured registry.
` + problems.slice(0, 20).map((p) => `- ${p}`).join("\n") + (problems.length > 20 ? `
- and ${problems.length - 20} more` : "") + "\nRemove these packages with code_app_add_dependency (remove), or pin each to a registry version.");
}
function escapingLinks(dir) {
  const modules = join(dir, "frontend", "node_modules");
  if (!existsSync(modules))
    return [];
  let base;
  try {
    base = realpathSync(dir);
  } catch {
    return [];
  }
  const sdk = (process.env.TOOLJET_SDK_SPEC ?? "").replace(/^file:/, "");
  let sdkReal;
  try {
    sdkReal = sdk ? realpathSync(sdk) : void 0;
  } catch {
    sdkReal = void 0;
  }
  const out = [];
  const check = (full) => {
    let link = false;
    try {
      link = lstatSync(full).isSymbolicLink();
    } catch {
      return;
    }
    if (!link)
      return;
    let target;
    try {
      target = realpathSync(full);
    } catch {
      return;
    }
    if (isInside2(base, target) || sdkReal && target === sdkReal)
      return;
    out.push(relative(dir, full).split(sep).join("/"));
  };
  for (const entry of readdirSync(modules, { withFileTypes: true })) {
    const full = join(modules, entry.name);
    if (entry.name.startsWith("@") && entry.isDirectory()) {
      for (const child of readdirSync(full))
        check(join(full, child));
    } else {
      check(full);
    }
  }
  return out.sort();
}
function removeEscapingLinks(dir) {
  const links = escapingLinks(dir);
  if (!links.length)
    return void 0;
  for (const rel of links)
    rmSync(join(dir, rel), { force: true });
  return new Error(`The install linked ${links.join(", ")} to a folder outside the project; ${links.length > 1 ? "those links were" : "that link was"} removed. Only registry packages may be installed.`);
}
var WRITES_MARKER = join(".tooljet", "agent-writes.json");
function markAgentWrites(dir) {
  try {
    mkdirSync(join(dir, ".tooljet"), { recursive: true });
    writeFileSync(join(dir, WRITES_MARKER), JSON.stringify({ at: (/* @__PURE__ */ new Date()).toISOString(), pid: process.pid }) + "\n");
  } catch {
  }
}
var hasAgentWrites = (dir) => {
  const ttl = Number(process.env.MCP_CODE_WRITES_MARKER_TTL_MS ?? 6 * 36e5);
  const at = statSync(join(dir, WRITES_MARKER), { throwIfNoEntry: false })?.mtimeMs;
  return at !== void 0 && (!(ttl > 0) || Date.now() - at < ttl);
};
function clearAgentWrites(dir) {
  rmSync(join(dir, WRITES_MARKER), { force: true });
}
function beforePullCopies(dir) {
  const folder = join(dir, ".tooljet", "before-pull");
  if (!existsSync(folder))
    return [];
  return readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => ({ name: entry.name, at: statSync(join(folder, entry.name)).mtimeMs })).sort((a, b) => b.at - a.at || (a.name < b.name ? 1 : -1)).map((entry) => `.tooljet/before-pull/${entry.name}`);
}
function pruneBeforePull(dir, keep = 3) {
  const copies = beforePullCopies(dir);
  for (const old of copies.slice(keep))
    rmSync(join(dir, old), { recursive: true, force: true });
  return copies.slice(0, keep);
}
var alive2 = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};
var ProjectBusyError = class extends Error {
};
async function withProjectLock(lock, work, { waitMs, pollMs = 100 } = {}) {
  const wait = waitMs ?? Number(process.env.MCP_CODE_PROJECT_LOCK_WAIT_MS ?? 6e5);
  const stale2 = Number(process.env.MCP_CODE_PROJECT_LOCK_STALE_MS ?? 18e5);
  const deadline = Date.now() + wait;
  mkdirSync(dirname(lock), { recursive: true });
  const token = `${process.pid}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
  for (; ; ) {
    try {
      mkdirSync(lock);
      writeFileSync(join(lock, "owner"), JSON.stringify({ pid: process.pid, at: Date.now(), token }));
      break;
    } catch (error) {
      if (error.code !== "EEXIST")
        throw error;
      let owner = {};
      try {
        owner = JSON.parse(readFileSync(join(lock, "owner"), "utf8"));
      } catch {
        owner = { at: statSync(lock, { throwIfNoEntry: false })?.mtimeMs };
      }
      const gone = owner.pid !== void 0 && owner.pid !== process.pid && !alive2(owner.pid) || owner.at !== void 0 && Date.now() - owner.at > stale2;
      if (gone) {
        rmSync(lock, { recursive: true, force: true });
        continue;
      }
      if (Date.now() >= deadline) {
        throw new ProjectBusyError("Another build is working on this app's code right now, so nothing was done. Try again in a minute.");
      }
      await new Promise((r) => setTimeout(r, pollMs));
    }
  }
  try {
    return await work();
  } finally {
    try {
      const owner = JSON.parse(readFileSync(join(lock, "owner"), "utf8"));
      if (owner.token === token)
        rmSync(lock, { recursive: true, force: true });
    } catch {
    }
  }
}
var run2 = promisify(execFile);
var USER_WORDS = ` Talk to the user about "the app's code" and its versions (v1, v2): one version line, as for any app. Never say code version, revision, publishing code, bundle, library, manifest, root component, dev track or pin, and never show internal names, ids or paths.`;
var noCodeIdentity = (client) => ({
  client,
  workspaceId: async () => "",
  apiUrl: "",
  appUrl: ""
});
var scope = new AsyncLocalStorage();
var current = () => {
  const active = scope.getStore();
  if (!active)
    throw new Error("Code tools need a request identity");
  return active;
};
var SAFE_WORKSPACE = /^[A-Za-z0-9-]{1,64}$/;
var deploymentKey = (apiUrl) => {
  let url;
  try {
    url = new URL(apiUrl);
  } catch {
    throw new Error("This request names no valid ToolJet backend.");
  }
  if (!["http:", "https:"].includes(url.protocol))
    throw new Error("This request names no valid ToolJet backend.");
  const canonical = `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, "")}`;
  return `d_${createHash("sha256").update(canonical).digest("hex").slice(0, 24)}`;
};
var inScope = (context, handler) => async (args) => {
  try {
    if (!context.credential?.sessionToken && !context.credential?.pat)
      throw new Error("Code tools act for a signed-in user, and this request names none.");
    const deployment = deploymentKey(context.apiUrl);
    const workspace = await context.workspaceId();
    if (!SAFE_WORKSPACE.test(workspace))
      throw new Error("This request has no valid workspace.");
    const { sessionToken, pat } = context.credential;
    const reader = sha(sessionToken ? `session:${sessionToken}` : `pat:${pat}`);
    const { authorized, versions } = cachesFor(context);
    return await scope.run({ ...context, workspace, deployment, reader, authorized, versions }, () => handler(args));
  } catch (err) {
    return fail(err);
  }
};
var grantTtlMs = () => {
  const ttl = Number(process.env.MCP_CODE_APP_AUTH_TTL_MS ?? 3e4);
  return Number.isFinite(ttl) && ttl >= 0 ? ttl : 3e4;
};
var callerCaches = /* @__PURE__ */ new WeakMap();
var cachesFor = (context) => {
  const known = callerCaches.get(context) ?? { authorized: /* @__PURE__ */ new Map(), versions: /* @__PURE__ */ new Map() };
  callerCaches.set(context, known);
  return known;
};
var authorizeApp = async (appId, need, requestedId) => {
  const active = current();
  const key = `${editingVersionKey(appId)}\0${requestedId ?? ""}`;
  const known = active.authorized.get(key);
  if (known && Date.now() - known.at < grantTtlMs() && known[need])
    return;
  active.authorized.delete(key);
  let app;
  try {
    app = await active.client.getApp(appId);
  } catch {
    throw new Error(`App ${appId} was not found in this workspace.`);
  }
  const owner = app?.organizationId ?? app?.organization_id;
  if (!owner || owner !== active.workspace)
    throw new Error(`App ${appId} was not found in this workspace.`);
  if (app?.type === "module") {
    throw new Error(`App ${appId} is a module, and Code mode is for apps only: its code cannot be read, changed, built or installed here. Nothing was changed. For a Code mode build, create an app with create_app build_mode "code".`);
  }
  const versionId = requestedId ?? app?.editing_version?.id ?? app?.editingVersion?.id;
  rememberEditingVersion(appId, app);
  let access;
  try {
    if (!versionId)
      throw new Error("no version");
    access = await active.client.codeSourceAccess(appId, versionId);
  } catch {
    throw new Error(need === "edit" ? `ToolJet could not confirm that you can edit app ${appId}, so nothing was changed.` : `ToolJet could not confirm that you can read app ${appId}'s code, so nothing was read.`);
  }
  const grant = { read: access.read, edit: access.read && access.write, at: Date.now() };
  active.authorized.set(key, grant);
  if (need === "edit" && !grant.edit) {
    throw new Error(grant.read ? `You can view app ${appId} but not edit it, so its code cannot be changed, built or installed here.` : `You can view app ${appId} but not edit it or read its code, so its code cannot be changed, built or installed here.`);
  }
  if (need === "read" && !grant.read)
    throw new Error(`You can use app ${appId} but ToolJet does not let you read its code.`);
};
var baseRoot = () => resolve(process.env.TOOLJET_CODE_APP_ROOT || join(homedir(), "tooljet-code-apps"));
var root = () => join(baseRoot(), current().deployment, current().workspace);
var legacyFolders = () => {
  const owner = process.env.MCP_CODE_LEGACY_DEPLOYMENT_URL || process.env.TOOLJET_URL || process.env.TOOLJET_DEPLOYMENT_URL || process.env.TOOLJET_APP_URL || "http://localhost:3000";
  try {
    if (deploymentKey(owner) !== current().deployment)
      return [];
  } catch {
    return [];
  }
  return [join(baseRoot(), current().workspace), baseRoot()];
};
var NAME = /^[a-z][a-z0-9-]{1,40}$/;
var projectDir = (name) => {
  if (!NAME.test(name))
    throw new Error(`name must match ${NAME} (lowercase letters, digits, hyphens)`);
  return join(root(), name);
};
var appIdOf = (dir) => {
  try {
    return JSON.parse(readFileSync(join(dir, "app.json"), "utf8")).appId;
  } catch {
    return void 0;
  }
};
var projectsIn = (folder, appId) => {
  if (!existsSync(folder))
    return [];
  return readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory() && NAME.test(entry.name) && appIdOf(join(folder, entry.name)) === appId).map((entry) => entry.name).sort((a, b) => statSync(join(folder, b, "app.json")).mtimeMs - statSync(join(folder, a, "app.json")).mtimeMs);
};
var projectsForApp = (appId) => {
  for (const folder of legacyFolders()) {
    for (const name of projectsIn(folder, appId)) {
      mkdirSync(root(), { recursive: true });
      if (!existsSync(join(root(), name)))
        renameSync(join(folder, name), join(root(), name));
    }
  }
  return projectsIn(root(), appId);
};
var APP_ID = external_exports.string().uuid().optional().describe("The app's id: finds its project, so you never have to know the folder name");
var PROJECT_NAME = external_exports.string().regex(NAME).optional().describe("The project folder, when you know it; app_id is enough");
var VERSION_ID = external_exports.string().uuid().optional().describe("The app version to work on: the one open in the editor. Leave it out for the app's draft (with git sync, this request's branch draft).");
var locateProject = async (args, need) => {
  let dir;
  if (args.app_id) {
    await authorizeApp(args.app_id, need, args.version_id);
    const [found] = projectsForApp(args.app_id);
    if (!found)
      throw new Error(`no Code mode project for app ${args.app_id}; call code_app_scaffold with this app_id`);
    dir = join(root(), found);
  } else {
    if (!args.name)
      throw new Error("give app_id (or the project name)");
    dir = projectDir(args.name);
    const legacy = existsSync(join(dir, "app.json")) ? void 0 : legacyFolders().map((folder) => join(folder, args.name)).find((candidate) => existsSync(join(candidate, "app.json")));
    const owner = appIdOf(legacy ?? dir);
    if (!owner)
      throw new Error(`no app project "${args.name}"; call code_app_scaffold first`);
    await authorizeApp(owner, need, args.version_id);
    if (legacy) {
      mkdirSync(root(), { recursive: true });
      renameSync(legacy, dir);
    }
  }
  touchProject(dir);
  return dir;
};
var projectLockPath = (dir) => join(baseRoot(), ".locks", `${current().deployment}.${current().workspace}.${basename(dir)}`);
var onProject = (dir, work) => withProjectLock(projectLockPath(dir), work);
var STYLE_FILES = /* @__PURE__ */ new Set(["frontend/styles/theme.css", "frontend/styles/global.css"]);
var editable = (dir, path) => {
  const full = resolve(dir, path);
  const rel = relative(dir, full).split(sep).join("/");
  if (!(rel === "app.json" || STYLE_FILES.has(rel) || rel.startsWith("frontend/src/") && !rel.endsWith("tooljet.gen.ts"))) {
    throw new Error(`"${path}" is not editable: write app.json, frontend/styles/theme.css, frontend/styles/global.css or files under frontend/src/ (tooljet.gen.ts is generated)`);
  }
  const unstored = unstoredSegment(rel.slice("frontend/".length));
  if (rel.startsWith("frontend/") && unstored) {
    throw new Error(unstored === "node_modules" ? `"${path}" is not editable: nothing may be written under a node_modules folder (add packages with code_app_add_dependency)` : `"${path}" is not editable: files and folders whose names start with a dot are never stored with the app`);
  }
  return insideProject(dir, rel, path);
};
var TEXT = /\.(tsx?|jsx?|json|css|md)$/i;
var listFiles = (dir, base = dir, out = []) => {
  if (!existsSync(dir))
    return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "dist"].includes(entry.name) || entry.name.startsWith("."))
      continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory())
      listFiles(full, base, out);
    else if (entry.isFile() && TEXT.test(entry.name) && entry.name !== "package-lock.json")
      out.push(relative(base, full).split(sep).join("/"));
  }
  return out.sort();
};
var strip2 = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");
var HOST_ENV = [
  "PATH",
  "TMPDIR",
  "TEMP",
  "TMP",
  "LANG",
  "LC_ALL",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "NO_PROXY",
  "http_proxy",
  "https_proxy",
  "no_proxy",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "TOOLJET_SDK_SPEC",
  "TOOLJET_APP_SCANNER_BIN"
];
var SECRET_NAME = /TOKEN|SECRET|PASSWORD|PASSWD|KEY|PAT$|CREDENTIAL|COOKIE/i;
var operatorEnv = () => (process.env.MCP_CODE_CLI_ENV_PASS ?? "").split(",").map((name) => name.trim()).filter((name) => name && !SECRET_NAME.test(name));
var cliHome;
var buildHome = () => cliHome ??= mkdtempSync(join(tmpdir(), CLI_HOME_PREFIX));
process.once("exit", () => {
  if (cliHome)
    rmSync(cliHome, { recursive: true, force: true });
});
var cliEnv = () => {
  const active = current();
  const env = {};
  for (const name of [...HOST_ENV, ...operatorEnv()])
    if (process.env[name] !== void 0)
      env[name] = process.env[name];
  const { sessionToken, pat } = active.credential ?? {};
  return {
    ...env,
    HOME: buildHome(),
    USERPROFILE: buildHome(),
    FORCE_COLOR: "0",
    // The CLI is oclif: under NODE_ENV=development it loads its TypeScript sources instead of the build and fails
    // ("Unexpected token ':'"). A ToolJet server running in development passes that on to this MCP server.
    NODE_ENV: "production",
    TOOLJET_CLI_SERVER_MODE: "1",
    TOOLJET_URL: active.apiUrl,
    TOOLJET_APP_URL: process.env.TOOLJET_DEPLOYMENT_URL ?? active.appUrl,
    ...sessionToken ? { TOOLJET_SESSION_TOKEN: sessionToken, TOOLJET_WORKSPACE_ID: active.workspace } : { TOOLJET_PAT: pat },
    // npm's cache is by content hash, so projects can share it; a home per process alone would download everything each build.
    npm_config_cache: process.env.MCP_CODE_NPM_CACHE ?? join(baseRoot(), ".npm-cache"),
    ...registry() ? { npm_config_registry: registry() } : {}
  };
};
var registry = () => process.env.npm_config_registry ?? process.env.NPM_CONFIG_REGISTRY;
var COUNTED_COMMANDS = /* @__PURE__ */ new Set(["library build", "app dev", "app install", "app check"]);
var runCli = async (cwd, args, timeoutMs) => {
  const [cmd, pre] = process.env.TOOLJET_CLI ? ["node", [process.env.TOOLJET_CLI]] : ["tooljet", []];
  try {
    const { stdout, stderr } = await run2(cmd, [...pre, ...args], { cwd, timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, env: cliEnv() });
    return { code: 0, output: strip2(stdout + stderr) };
  } catch (err) {
    const e = err;
    return { code: typeof e.code === "number" ? e.code : 1, output: strip2((e.stdout ?? "") + (e.stderr ?? e.message ?? "")) };
  }
};
var serverModeChecked;
var requireServerModeCli = () => {
  if (process.env.MCP_CODE_CLI_HANDSHAKE === "0")
    return Promise.resolve();
  serverModeChecked ??= runCli(baseRoot(), ["app", "server-mode"], 6e4).then((answer) => {
    if (!answer.output.includes("tooljet-server-mode:1")) {
      serverModeChecked = void 0;
      throw new Error("This server's ToolJet CLI does not support server mode, so Code builds are off here. Update the CLI.");
    }
  });
  return serverModeChecked;
};
var cliReady;
var codeCliProblem = () => {
  if (process.env.MCP_CODE_CLI_HANDSHAKE === "0")
    return Promise.resolve(void 0);
  cliReady ??= (async () => {
    const [cmd, pre] = process.env.TOOLJET_CLI ? ["node", [process.env.TOOLJET_CLI]] : ["tooljet", []];
    const env = { HOME: buildHome(), USERPROFILE: buildHome(), FORCE_COLOR: "0", NODE_ENV: "production", TOOLJET_CLI_SERVER_MODE: "1" };
    for (const name of HOST_ENV)
      if (process.env[name] !== void 0)
        env[name] = process.env[name];
    try {
      const { stdout, stderr } = await run2(cmd, [...pre, "app", "server-mode"], { timeout: 6e4, env });
      if (strip2(stdout + stderr).includes("tooljet-server-mode:1"))
        return void 0;
      return CLI_TOO_OLD;
    } catch (err) {
      const e = err;
      if (e.code === "ENOENT" || /MODULE_NOT_FOUND|Cannot find module/.test(e.stderr ?? ""))
        return CLI_MISSING;
      return /Unknown command|not a tooljet command|command .*not found/i.test(strip2((e.stdout ?? "") + (e.stderr ?? ""))) ? CLI_TOO_OLD : CLI_MISSING;
    }
  })().then((problem) => {
    if (problem)
      cliReady = void 0;
    return problem;
  });
  return cliReady;
};
var CLI_FIX = "install it with `npm install -g @tooljet/cli@beta` (or set TOOLJET_CLI to its entry point), then try again";
var CLI_MISSING = `Code mode apps are built with the ToolJet CLI on the machine running this MCP server, and it is not installed: ${CLI_FIX}. No app was created. Or build a visual app (create_app without build_mode).`;
var CLI_TOO_OLD = `The ToolJet CLI on the machine running this MCP server is too old for Code mode: ${CLI_FIX}. No app was created. Or build a visual app (create_app without build_mode).`;
async function cli(cwd, args, timeoutMs = 3e5) {
  mkdirSync(baseRoot(), { recursive: true });
  await requireServerModeCli();
  const command = args.filter((a) => !a.startsWith("-")).slice(0, 2).join(" ");
  if (!COUNTED_COMMANDS.has(command))
    return runCli(cwd, args, timeoutMs);
  return withBuildSlot(baseRoot(), `${current().deployment}.${current().workspace}`, () => runCli(cwd, args, timeoutMs));
}
var PLACEHOLDER_NAME = /^Untitled App\b/;
async function nameApp(client, dir, name, replaceName) {
  let snapshot;
  try {
    snapshot = JSON.parse(readFileSync(join(dir, ".tooljet", "snapshot.json"), "utf8"));
  } catch {
    return {};
  }
  const standIn = PLACEHOLDER_NAME.test(snapshot.appName ?? "") || !!replaceName && snapshot.appName === replaceName;
  if (!client || !snapshot.appId || !snapshot.versionId || !standIn || snapshot.appName === name)
    return {};
  try {
    await client.renameApp(snapshot.appId, snapshot.versionId, name);
    return { renamed_to: name };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/exist|unique|duplicate|taken|conflict|409|422/i.test(message))
      return { rename_warning: `Could not name the app: ${message}` };
    const fallback = `${name} ${Math.random().toString(36).slice(2, 5)}`;
    await client.renameApp(snapshot.appId, snapshot.versionId, fallback);
    return { renamed_to: fallback, rename_warning: `App name "${name}" is already used in this workspace; the app was named "${fallback}" instead.` };
  }
}
function parseReport(output) {
  const start = output.indexOf("{");
  const end = output.lastIndexOf("}");
  if (start < 0 || end < start)
    return null;
  try {
    return JSON.parse(output.slice(start, end + 1));
  } catch {
    return null;
  }
}
var securitySummary = (security) => !security ? { error: "no security report (the CLI predates tooljet app check --json)" } : security.error ? { error: security.error } : {
  gate: security.gate,
  counts: security.counts,
  not_run: (security.notRun ?? []).map((n) => `${n.id}${n.reason ? `: ${n.reason}` : ""}`),
  findings: (security.findings ?? []).slice(0, 40),
  ...(security.findings?.length ?? 0) > 40 ? { more_findings: security.findings.length - 40 } : {}
};
function withDependencies(pkg, packages) {
  const dependencies = { ...pkg.dependencies ?? {} };
  for (const p of packages)
    dependencies[p.name] = p.version;
  return { ...pkg, dependencies: Object.fromEntries(Object.entries(dependencies).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) };
}
function withoutDependencies(pkg, names) {
  const drop = (deps) => deps && Object.fromEntries(Object.entries(deps).filter(([name]) => !names.includes(name)));
  return { ...pkg, ...pkg.dependencies ? { dependencies: drop(pkg.dependencies) } : {}, ...pkg.devDependencies ? { devDependencies: drop(pkg.devDependencies) } : {} };
}
var PACKAGE_NAME = /^(@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/;
var PACKAGE_SPEC = /^(@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*(@[A-Za-z0-9.^~<>=*| -]+)?$/;
function codeAppScaffoldTool(context) {
  return {
    name: "code_app_scaffold",
    title: "Scaffold Code Mode App",
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: "Create the Code mode project for an app you created with create_app: app.json (the app and its routes, its screens) and frontend/ (React + TypeScript on shadcn + Tailwind, react-router through AppRouter). Create the app's queries (code_app_data) BEFORE this, so the typed hooks it writes (frontend/src/tooljet.gen.ts: useAppQuery, row types, ROUTES, routePath, PAGES) list them. Returns the files and the generated hooks." + USER_WORDS,
    inputSchema: {
      name: external_exports.string().regex(NAME).describe("Project folder: lowercase letters, digits and hyphens, e.g. inventory-console"),
      display_name: external_exports.string().min(1).max(100).describe(`The app's name; an app still called "Untitled App" is renamed to it`),
      app_id: external_exports.string().uuid().describe("The app from create_app"),
      rename_from: external_exports.string().max(100).optional().describe("Set by ToolJet; leave it out"),
      version_id: VERSION_ID
    },
    handler: inScope(context, async (args) => {
      try {
        await authorizeApp(args.app_id, "edit", args.version_id);
        if (args.version_id)
          await requestedVersion(args.app_id, args.version_id, "edit");
        cleanOldProjects(baseRoot());
        const [existing] = projectsForApp(args.app_id);
        let name = args.name;
        const taken = !existing && appIdOf(projectDir(name));
        if (taken && taken !== args.app_id && process.env.MCP_CODE_SCAFFOLD_FREE_NAME !== "0")
          name = `${args.name.slice(0, 32).replace(/-+$/, "")}-${args.app_id.slice(0, 8)}`;
        const dir = existing ? join(root(), existing) : projectDir(name);
        return await onProject(dir, async () => {
          const owner = appIdOf(dir);
          if (!existing && owner && owner !== args.app_id)
            throw new Error(`project "${name}" belongs to app ${owner}; choose another name`);
          const created = !existsSync(join(dir, "app.json"));
          if (created) {
            mkdirSync(root(), { recursive: true });
            const init = await cli(root(), ["app", "init", name, "--name", args.display_name, "--no-install"]);
            if (init.code !== 0)
              throw new Error(`tooljet app init failed: ${init.output}`);
            const appFile = join(dir, "app.json");
            writeFileSync(appFile, JSON.stringify({ ...JSON.parse(readFileSync(appFile, "utf8")), appId: args.app_id }, null, 2) + "\n");
            const install = await installDependencies(dir, "Installing the template");
            if (install.code !== 0)
              throw new Error(`tooljet app install failed: ${install.output}`);
          }
          if (await followRequestVersion(dir, args.version_id, "edit"))
            await ensureFresh(dir);
          const pull = await cli(dir, ["app", "pull"]);
          if (pull.code !== 0)
            throw new Error(`tooljet app pull failed: ${pull.output}`);
          const restored = created ? await restoreStoredCode(dir) : {};
          const naming = await nameApp(context.client, dir, args.display_name, args.rename_from);
          if (!existing && !restored.stored_code)
            rememberScaffold(dir);
          const visual = created ? await visualAppWarning(context.client, args.app_id) : void 0;
          return ok({
            project_dir: dir,
            ...visual ? { warning: visual } : {},
            ...naming,
            ...restored,
            ...existing ? { existing_project: existing, note: `This app already has a project, "${existing}"; it is used as is.` } : {},
            files: listFiles(dir),
            app_json: JSON.parse(readFileSync(join(dir, "app.json"), "utf8")),
            generated_hooks: readFileSync(join(dir, "frontend", "src", "tooljet.gen.ts"), "utf8"),
            next: "Set the routes in app.json, write the screens under frontend/src/App/, then code_app_install with verify: true."
          });
        });
      } catch (err) {
        return fail(err);
      }
    })
  };
}
async function visualAppWarning(client, appId) {
  const app = await client.getApp(appId).catch(() => null);
  if (!app || isCodeModeApp(app))
    return void 0;
  return 'This app was created as a visual app, not a Code mode app (create_app without build_mode "code"). Its code will run, but ToolJet will treat it as visual. If this is a new build, create the app again with create_app build_mode "code" and scaffold that one instead; tell the user which app you used.';
}
async function restoreStoredCode(dir) {
  const manifest = join(dir, "frontend", "package.json");
  const before = existsSync(manifest) ? readFileSync(manifest, "utf8") : "";
  const pull = await cli(dir, ["app", "source-pull", "--force"], 6e4);
  if (pull.code !== 0 && /\b(401|403)\b|unauthori[sz]ed|forbidden/i.test(pull.output))
    throw new Error("ToolJet refused access to this app's stored code.");
  if (pull.code !== 0)
    return { sync_warning: `Could not bring the app's stored code into the new project: ${pull.output.trim().slice(0, 300)}` };
  if (/No source is stored/i.test(pull.output)) {
    nothingStored.add(dir);
    freshProjects.add(dir);
    lastSynced.set(dir, Date.now());
    return {};
  }
  if (!/Pulled revision|Already at revision/.test(pull.output))
    return {};
  if ((existsSync(manifest) ? readFileSync(manifest, "utf8") : "") !== before) {
    const install = await installDependencies(dir, "Installing the app's stored dependencies");
    if (install.code !== 0)
      throw new Error(`tooljet app install failed after bringing the app's code down: ${install.output}`);
  }
  freshProjects.add(dir);
  lastSynced.set(dir, Date.now());
  return {
    stored_code: "This app already has code on ToolJet: the project now holds it, not the template. Read the files you change before writing them, and keep the app's existing screens."
  };
}
async function installDependencies(dir, what, timeoutMs) {
  const refusal = dependencyRefusal(dir, what);
  if (refusal)
    throw refusal;
  const install = await cli(dir, ["app", "install"], timeoutMs);
  const escaped = removeEscapingLinks(dir);
  if (escaped)
    throw escaped;
  return install;
}
async function syncEditorEdits(dir, { force = false } = {}) {
  if (!force && nothingStored.has(dir))
    return {};
  if (force)
    forgetSourceRevision(dir);
  let pull = await cli(dir, ["app", "source-pull"], 6e4);
  let copy;
  if (force && pull.code !== 0 && /Not pulled\. These files differ/i.test(pull.output)) {
    const copies = new Set(beforePullCopies(dir));
    pull = await cli(dir, ["app", "source-pull", "--force"], 6e4);
    copy = pruneBeforePull(dir).find((kept) => !copies.has(kept));
  }
  if (pull.code !== 0 && /\b(401|403)\b|unauthori[sz]ed|forbidden/i.test(pull.output))
    throw new Error("ToolJet refused access to this app's stored code.");
  if (pull.code !== 0)
    return { sync_warning: `Could not check the ToolJet editor for edits: ${pull.output.trim().slice(0, 300)}` };
  if (/No source is stored/i.test(pull.output))
    nothingStored.add(dir);
  else
    nothingStored.delete(dir);
  lastSynced.set(dir, Date.now());
  return {
    .../Pulled revision/.test(pull.output) ? { editor_edits: pull.output.trim() } : {},
    ...copy ? { before_pull_copy: `The files this pull replaced are kept in ${copy} (the last 3 copies are kept).` } : {}
  };
}
var freshProjects = /* @__PURE__ */ new Set();
var nothingStored = /* @__PURE__ */ new Set();
var scaffoldHashes = /* @__PURE__ */ new Map();
var fileReaders = /* @__PURE__ */ new Map();
var lastRead = (dir, rel) => fileReaders.get(readKey(dir, rel))?.get(current().reader);
function rememberFile(dir, rel, content, action) {
  const key = readKey(dir, rel);
  const readers = fileReaders.get(key) ?? /* @__PURE__ */ new Map();
  const { reader } = current();
  const hash = sha(content);
  const ownWrite = action === "read" ? readers.get(reader)?.ownWrite : hash;
  readers.delete(reader);
  if (readers.size >= 32)
    readers.delete(readers.keys().next().value);
  readers.set(reader, { hash, moved: action === "edit", ownWrite });
  fileReaders.set(key, readers);
}
var lastSynced = /* @__PURE__ */ new Map();
var readSyncWindowMs = () => Number(process.env.MCP_CODE_APP_READ_SYNC_MS ?? 2e4);
var syncedRecently = (dir) => Date.now() - (lastSynced.get(dir) ?? -Infinity) < readSyncWindowMs();
var sha = (text2) => createHash("sha256").update(text2).digest("hex");
var readKey = (dir, rel) => `${dir}\0${rel}`;
function forgetSourceRevision(dir) {
  const file = join(dir, ".tooljet", "source.json");
  if (!existsSync(file))
    return;
  try {
    const state = JSON.parse(readFileSync(file, "utf8"));
    writeFileSync(file, JSON.stringify({ ...state, revision: -1 }, null, 2) + "\n");
  } catch {
  }
}
function rememberScaffold(dir) {
  for (const rel of listFiles(dir)) {
    const full = join(dir, rel);
    if (existsSync(full))
      scaffoldHashes.set(readKey(dir, rel), sha(readFileSync(full, "utf8")));
  }
}
var wroteHere = /* @__PURE__ */ new Set();
var unstoredWrites = (dir) => wroteHere.has(dir) || hasAgentWrites(dir);
function noteWrite(dir) {
  wroteHere.add(dir);
  markAgentWrites(dir);
}
async function ensureFresh(dir) {
  const switched = switchedVersion.has(dir);
  if (freshProjects.has(dir) && !switched)
    return {};
  const sync = await syncEditorEdits(dir, { force: switched || !unstoredWrites(dir) });
  if (switched) {
    if (sync.sync_warning)
      throw new Error(`This request's branch draft could not be loaded into the project, so nothing was changed. ${sync.sync_warning}`);
    if (nothingStored.has(dir))
      throw new Error("This request's branch draft has no stored code, and the project holds another branch's code, so nothing was changed. Open the app on this branch in ToolJet, then try again.");
    switchedVersion.delete(dir);
    wroteHere.delete(dir);
    clearAgentWrites(dir);
  }
  if (!sync.sync_warning)
    freshProjects.add(dir);
  return sync;
}
var prefetchedScans = /* @__PURE__ */ new Map();
var scanReuseMs = () => Number(process.env.MCP_CODE_APP_SCAN_REUSE_MS ?? 6e5);
var installReuse = () => process.env.MCP_CODE_INSTALL_REUSE !== "0" && !buildServiceUrl();
var devBuilt = /* @__PURE__ */ new Map();
function projectHash(dir) {
  const hash = createHash("sha256");
  const walk = (at) => {
    for (const entry of readdirSync(at, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
      if (entry.isDirectory() && ["node_modules", "dist", ".tooljet"].includes(entry.name))
        continue;
      const full = join(at, entry.name);
      if (entry.isDirectory())
        walk(full);
      else if (entry.isFile())
        hash.update(relative(dir, full)).update("\0").update(readFileSync(full)).update("\0");
    }
  };
  walk(dir);
  return hash.digest("hex");
}
function prefetchFullScan(dir) {
  if (process.env.MCP_CODE_APP_SCAN_PREFETCH === "0")
    return;
  const hash = projectHash(dir);
  const result = cli(dir, ["app", "check", "--json"]).then((check) => {
    try {
      return projectHash(dir) === hash ? check : null;
    } catch {
      return null;
    }
  });
  prefetchedScans.set(dir, { hash, at: Date.now(), result });
}
async function fullScan(dir) {
  const prefetched = prefetchedScans.get(dir);
  prefetchedScans.delete(dir);
  if (prefetched && Date.now() - prefetched.at < scanReuseMs() && projectHash(dir) === prefetched.hash) {
    const check = await prefetched.result;
    const security = check && parseReport(check.output)?.security;
    if (check && security && !security.error && projectHash(dir) === prefetched.hash)
      return { ...check, reused: true };
  }
  return { ...await cli(dir, ["app", "check", "--json"]), reused: false };
}
var sdkCopied = /* @__PURE__ */ new Set();
async function copySdkIn(dir) {
  let linked = false;
  try {
    linked = lstatSync(join(dir, "frontend", "node_modules", "@tooljet", "custom-component-sdk")).isSymbolicLink();
  } catch {
    return;
  }
  if (!linked || sdkCopied.has(dir))
    return;
  sdkCopied.add(dir);
  await installDependencies(dir, "Copying the SDK into the project", 18e4);
}
var TYPE_CHECKED = /^frontend\/(src\/.*\.tsx?|.*\.css)$/;
async function typeCheckAfterWrite(dir, written) {
  if (process.env.MCP_CODE_WRITE_TYPECHECK !== "1" || !written.some((rel) => TYPE_CHECKED.test(rel)))
    return void 0;
  await copySdkIn(dir);
  const result = await cli(join(dir, "frontend"), ["library", "typecheck", "--json"], 3e4);
  const report = parseReport(result.output);
  if (!Array.isArray(report?.problems))
    return void 0;
  if (!report.problems.length)
    return { errors: 0 };
  const problems = report.problems.map(fromChecked);
  const unwritten = problems.filter((p) => p.code === "TS2307" && /Cannot find module '\.{1,2}\//.test(p.message));
  const rest = problems.filter((p) => !unwritten.includes(p));
  return {
    errors: problems.length,
    ...rest.length ? { fix: formatProblems(rest, 25) } : {},
    ...unwritten.length ? { not_written_yet: [...new Set(unwritten.map((p) => `${/'([^']+)'/.exec(p.message)?.[1]} (imported at ${p.at})`))] } : {},
    note: "Fix these in this round of writes, before code_app_build. An import of a file you have not written yet clears once you write it."
  };
}
function changedLines(before, after) {
  const count = (text2) => text2.split("\n").reduce((m, l) => m.set(l, (m.get(l) ?? 0) + 1), /* @__PURE__ */ new Map());
  const a = count(before);
  const b = count(after);
  let changed = 0;
  for (const [line, n] of a)
    changed += Math.max(0, n - (b.get(line) ?? 0));
  for (const [line, n] of b)
    changed += Math.max(0, n - (a.get(line) ?? 0));
  return changed;
}
var clip = (line) => line.trim().length > 100 ? `${line.trim().slice(0, 100)}...` : line.trim();
function lineFinder(text2) {
  const starts = [0];
  for (let i = text2.indexOf("\n"); i >= 0; i = text2.indexOf("\n", i + 1))
    starts.push(i + 1);
  return (index) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = lo + hi + 1 >> 1;
      if (starts[mid] <= index)
        lo = mid;
      else
        hi = mid - 1;
    }
    return lo + 1;
  };
}
var startsOf = (text2, find) => {
  const at = [];
  if (!find)
    return at;
  const fail2 = new Int32Array(find.length);
  for (let i = 1, k = 0; i < find.length; i++) {
    while (k > 0 && find[i] !== find[k])
      k = fail2[k - 1];
    if (find[i] === find[k])
      k++;
    fail2[i] = k;
  }
  if (fail2[find.length - 1] === 0) {
    for (let i = text2.indexOf(find); i >= 0; i = text2.indexOf(find, i + find.length))
      at.push(i);
    return at;
  }
  for (let i = 0, k = 0; i < text2.length; i++) {
    if (k === 0) {
      i = text2.indexOf(find[0], i);
      if (i < 0)
        break;
    }
    while (k > 0 && text2[i] !== find[k])
      k = fail2[k - 1];
    if (text2[i] === find[k])
      k++;
    if (k === find.length) {
      at.push(i - k + 1);
      k = fail2[k - 1];
    }
  }
  return at;
};
var linesOf = (find) => find.replace(/\r?\n$/, "").split(/\r?\n/);
var endsWithBreak = (text2) => /\r?\n$/.test(text2);
var bare = (line) => {
  let a = 0;
  let b = line.length;
  while (a < b && (line[a] === " " || line[a] === "	"))
    a++;
  while (b > a && (line[b - 1] === " " || line[b - 1] === "	" || line[b - 1] === "\r"))
    b--;
  return line.slice(a, b);
};
function looseStarts(lines, find) {
  const wanted = linesOf(find).map(bare);
  if (!wanted.some(Boolean))
    return [];
  if (lines.length * wanted.length > ALIGN_LIMIT)
    return void 0;
  const end = lines.length - (endsWithBreak(find) ? 1 : 0);
  const trimmed = lines.map(bare);
  const starts = [];
  for (let i = 0; i + wanted.length <= end; i++)
    if (wanted.every((w, k) => trimmed[i + k] === w))
      starts.push(i);
  return starts;
}
function nearest(candidates, line) {
  let best = Infinity;
  let tied = [];
  for (const c of candidates) {
    const d = line < c.line ? c.line - line : line > c.last ? line - c.last : 0;
    if (d < best)
      [best, tied] = [d, [c]];
    else if (d === best)
      tied.push(c);
  }
  return tied.length === 1 ? { pick: tied[0], tied } : { tied };
}
function findHint(content, find, showLines = false, asRead = true, offerNearLine = asRead) {
  const lines = content.split("\n");
  const lineAt = lineFinder(content);
  const at = startsOf(content, find).slice(0, 6).map(lineAt);
  if (at.length > 1) {
    const shown = at.slice(0, 5).map((n) => `line ${n}${n > 1 ? ` (after "${clip(lines[n - 2])}")` : ""}`);
    const sameLine = new Set(at).size < at.length;
    return ` It is at ${shown.join("; ")}${at.length > 5 ? "; and more" : ""}. Add a neighbouring line to the find so it matches one place` + (offerNearLine && !sameLine ? ", or send near_line with the line of the one to change" : "") + " (replace_all: true changes every one).";
  }
  if (at.length === 1)
    return "";
  const starts = (looseStarts(lines, find) ?? []).map((i) => i + 1);
  if (starts.length === 1)
    return ` The same lines are at line ${starts[0]} with different indentation or spacing; copy them exactly as the file has them.`;
  if (starts.length > 1)
    return ` The same lines, with other indentation, are at lines ${starts.slice(0, 5).join(", ")}: add a neighbouring line${offerNearLine ? ", or send near_line with the line of the one to change" : ""}.`;
  const wanted = find.split("\n").map((l) => l.trim());
  const words = (l) => new Set(l.match(/[A-Za-z_$][\w$]*|\d+/g) ?? []);
  const key = wanted.reduce((a, b) => b.length > a.length ? b : a, "");
  const target = words(key);
  if (!target.size)
    return "";
  const scored = lines.map((l, i) => {
    const w = words(l);
    const shared = [...target].filter((t) => w.has(t)).length;
    return { n: i + 1, l, score: shared / Math.max(target.size, w.size) };
  }).filter((x) => x.score >= 0.5).sort((a, b) => b.score - a.score).slice(0, 2);
  if (!scored.length)
    return "";
  const quotes = !find.includes('"') && scored.some((x) => x.l.includes('"')) ? ' The file has double quotes on those lines and the find has none: copy them as they are (\\" inside the JSON string), not left out or rewritten.' : "";
  const closest = ` Closest: ${scored.map((x) => `line ${x.n}: "${clip(x.l)}"`).join("; ")}.${quotes}`;
  if (!showLines)
    return closest;
  const size = Math.min(wanted.length + 4, 14);
  let top = Math.max(1, scored[0].n - wanted.indexOf(key) - 2);
  if (scored[0].n > top + size - 3)
    top = Math.max(1, scored[0].n - size + 3);
  const bottom = Math.min(lines.length, top + size - 1);
  const cut = " [line cut here]";
  const stretch = lines.slice(top - 1, bottom).map((l) => l.length > 200 ? `${l.slice(0, 200)}${cut}` : l);
  const cutNote = stretch.some((l) => l.endsWith(cut)) ? `; "${cut.trim()}" is not in the file: copy only what comes before it` : "";
  const which = asRead ? "as the file has them now" : "as this call's earlier edits left them (a refused call writes none of them)";
  return `${closest} Lines ${top}-${bottom} ${which}${cutNote}:
${stretch.join("\n")}`;
}
var REPLACE_ALL_LIMIT = 2e6;
var spliceAt = (text2, at, length, insert) => text2.slice(0, at) + insert + text2.slice(at + length);
var indentOf = (line) => /^[ \t]*/.exec(line)[0];
var ALIGN_LIMIT = 1e6;
function sameLines(a, b) {
  const pairs = /* @__PURE__ */ new Map();
  const [n, m] = [a.length, b.length];
  const longest = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      longest[i][j] = a[i] === b[j] ? longest[i + 1][j + 1] + 1 : Math.max(longest[i + 1][j], longest[i][j + 1]);
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[i] === b[j])
      pairs.set(j++, i++);
    else if (longest[i + 1][j] >= longest[i][j + 1])
      i++;
    else
      j++;
  }
  return pairs;
}
function placeLooselyAt(before, lines, start, edit) {
  const findLines = linesOf(edit.find);
  const matched = lines.slice(start, start + findLines.length);
  const span = matched.length > 1 ? `lines ${start + 1}-${start + matched.length}` : `line ${start + 1}`;
  const replaceLines = edit.replace === "" ? [] : linesOf(edit.replace);
  const copy = ` only with other whitespace: copy it exactly as the file has it`;
  if (start === 0 && before.startsWith("\uFEFF"))
    return { refusal: `the find matches ${span}${copy} (the file starts with a byte order mark).` };
  if (findLines.length * replaceLines.length > ALIGN_LIMIT)
    return { refusal: `the find matches ${span}${copy}, or send a smaller edit.` };
  const first = findLines.findIndex((l) => bare(l));
  const from = indentOf(findLines[first]);
  const to = indentOf(matched[first]);
  const shifted = (l) => {
    const own = indentOf(l);
    if (own.startsWith(from))
      return to + l.slice(from.length);
    if (from.startsWith(own) && to.endsWith(from.slice(own.length)))
      return to.slice(0, to.length - (from.length - own.length)) + l.slice(own.length);
    return void 0;
  };
  const offBy = (l, k) => {
    const line = shifted(l);
    return line === void 0 || indentOf(line) !== indentOf(matched[k]);
  };
  if (findLines.some((l, k) => bare(l) && bare(matched[k]) && offBy(l, k)))
    return { refusal: `the find matches ${span} only with its lines indented differently from the file's, and not all by the same amount: copy them exactly as the file has them.` };
  if (findLines.length === replaceLines.length && endsWithBreak(edit.find) === endsWithBreak(edit.replace) && findLines.every((line, i) => bare(line) === bare(replaceLines[i])))
    return { refusal: `the find matches ${span} only with other whitespace, and the replace changes nothing but whitespace: copy the find exactly as the file has it.` };
  if (from !== to && [...findLines, ...replaceLines].some((l) => l.includes("`")))
    return { refusal: `the find matches ${span}${copy} (a template literal runs across its lines, and moving them would change its text).` };
  const kept = sameLines(findLines, replaceLines);
  let offset = 0;
  for (let i = 0; i < start; i++)
    offset += lines[i].length + 1;
  const trailing = (l) => {
    const end = l.endsWith("\r") ? l.length - 1 : l.length;
    let from2 = end;
    while (from2 > 0 && (l[from2 - 1] === " " || l[from2 - 1] === "	"))
      from2--;
    return l.slice(from2, end);
  };
  const rewritten = /* @__PURE__ */ new Set();
  let [lastFind, lastReplace] = [-1, -1];
  for (const [j, k] of [...kept.entries(), [replaceLines.length, findLines.length]]) {
    if (j - lastReplace > 1)
      for (let i = lastFind + 1; i < k; i++)
        rewritten.add(i);
    [lastFind, lastReplace] = [k, j];
  }
  const keptFind = new Set(kept.values());
  const added = new Set(replaceLines.filter((_, j) => !kept.has(j)).map(bare));
  findLines.forEach((l, k) => {
    if (!keptFind.has(k) && added.has(bare(l)))
      rewritten.add(k);
  });
  const ends = findLines.findIndex((l, k) => rewritten.has(k) && bare(matched[k]) !== "" && trailing(l) !== trailing(matched[k]));
  if (ends >= 0)
    return { refusal: `the find matches ${span}${copy} (line ${start + ends + 1} ends in other spaces or tabs than the find's, and the edit changes that line).` };
  const out = [];
  for (const [j, l] of replaceLines.entries()) {
    const k = kept.get(j);
    if (k !== void 0)
      out.push(matched[k].replace(/\r$/, ""));
    else if (!bare(l))
      out.push(l);
    else {
      const line = shifted(l);
      if (line === void 0)
        return { refusal: `the find matches ${span}${copy}; line ${j + 1} of the replace cannot be indented to fit it.` };
      out.push(line);
    }
  }
  const eol = start < lines.length - 1 ? matched[0].endsWith("\r") ? "\r\n" : "\n" : /\r?\n/.exec(before)?.[0] ?? "\n";
  const insert = out.join(eol) + (endsWithBreak(edit.replace) ? eol : "");
  const withBreak = endsWithBreak(edit.find) && start + matched.length < lines.length;
  const length = matched.reduce((n, l) => n + l.length + 1, 0) - 1 + (withBreak ? 1 : matched[matched.length - 1].endsWith("\r") ? -1 : 0);
  return {
    content: spliceAt(before, offset, length, insert),
    note: `the find matched ${span} once indentation and trailing spaces were set aside; the lines it changed were indented to fit`
  };
}
function placeEdit(before, edit, options = {}) {
  if (!edit.find)
    return { refusal: "the find is empty: send the text to change, copied from the file as it is now." };
  if (edit.near_line && edit.replace_all)
    return { refusal: "near_line picks one place and replace_all changes every one: send one of them." };
  const usable = !options.changedInCall;
  const anchored = usable && !options.movedSinceRead;
  if (edit.near_line && !usable)
    return { refusal: "near_line counts lines of the file as you read it, and an earlier change of this call already changed this file: add a neighbouring line to the find so it matches one place, or send this edit in a call of its own after reading the file again." };
  if (edit.near_line && !anchored)
    return { refusal: "near_line counts lines of the file as you last read it, and an edit written since then has moved them: add a neighbouring line to the find so it matches one place, or read the file again and send the line it has now." };
  const lines = before.split("\n");
  const lineCount = lines.length - (before.endsWith("\n") ? 1 : 0);
  if (edit.near_line && edit.near_line > Math.max(lineCount, 1))
    return { refusal: `near_line ${edit.near_line} is past the end of the file, which has ${lineCount} lines: send the line of the one to change.` };
  const exact = startsOf(before, edit.find);
  const splice = (at) => ({ content: spliceAt(before, at, edit.find.length, edit.replace) });
  if (exact.length === 1 && !edit.near_line && !edit.replace_all)
    return splice(exact[0]);
  if (exact.length > 1 && !edit.near_line && !edit.replace_all)
    return { refusal: `the find text appears ${exact.length} times; it must match exactly once (copy it from the file as it is now).${findHint(before, edit.find, options.showLines, usable, anchored)}` };
  const lineAt = lineFinder(before);
  const exactLines = new Set(exact.map(lineAt));
  const scanned = anchored ? looseStarts(lines, edit.find) : [];
  if (scanned === void 0 && edit.near_line)
    return { refusal: "the file and the find are too long to look for copies with other indentation near near_line: add neighbouring lines so the find matches one place exactly, without near_line." };
  const loose = scanned ?? [];
  const looseOnly = loose.filter((i) => !exactLines.has(i + 1)).map((i) => i + 1);
  if (edit.replace_all) {
    if (!exact.length)
      return { refusal: `replace_all changes the places the find occurs exactly, and it occurs 0 times (copy it from the file as it is now).${findHint(before, edit.find, options.showLines, usable, anchored)}` };
    const parts = before.split(edit.find);
    const count = parts.length - 1;
    const size = before.length + count * (edit.replace.length - edit.find.length);
    if (size > REPLACE_ALL_LIMIT)
      return { refusal: `replace_all would change ${count} places and make the file ${size} characters long: send a narrower find.` };
    const content = parts.join(edit.replace);
    const notes = [
      ...count > 1 ? [`replaced all ${count} places the find occurs`] : [],
      ...count < exact.length ? [`matches that overlap were replaced once each: ${count} of ${exact.length}`] : [],
      ...looseOnly.length ? ["replace_all changes exact copies only: lines that match it with other indentation were left as they are"] : []
    ];
    return { content, ...notes.length ? { note: notes.join("; ") } : {} };
  }
  if (edit.near_line) {
    const size = linesOf(edit.find).length;
    const candidates = [
      ...exact.map((at) => ({ exact: true, at, line: lineAt(at), last: lineAt(at + edit.find.length - 1) })),
      ...looseOnly.map((line) => ({ exact: false, at: line - 1, line, last: line + size - 1 }))
    ];
    if (candidates.length) {
      const { pick, tied } = nearest(candidates, edit.near_line);
      if (!pick) {
        const at = [...new Set(tied.map((c) => c.line))];
        return {
          refusal: at.length === 1 ? `the find occurs ${tied.length} times on line ${at[0]}, and near_line cannot tell them apart: make the find longer, with the text around the one to change.` : `the find could mean lines ${at.join(" and ")}, equally near line ${edit.near_line}: send the line of the one to change.`
        };
      }
      if (!pick.exact)
        return placeLooselyAt(before, lines, pick.at, edit);
      return candidates.length > 1 ? { ...splice(pick.at), note: `the find could mean ${candidates.length} places; changed the one at line ${pick.line}, nearest line ${edit.near_line}` } : splice(pick.at);
    }
  }
  if (!exact.length && loose.length === 1)
    return placeLooselyAt(before, lines, loose[0], edit);
  const moved = !exact.length && usable && !anchored ? " An earlier write changed this file since you last read it, so only an exact match places an edit: read it again first (what this edit asks for may already be there)." : "";
  return {
    refusal: `the find text appears ${exact.length} times; it must match exactly once (copy it from the file as it is now).${moved}${findHint(before, edit.find, options.showLines, usable, anchored)}`
  };
}
var isRewrite = (before, after) => {
  const changed = changedLines(before, after);
  const size = Math.max(before.split("\n").length, after.split("\n").length);
  return changed > 20 && changed > 0.4 * size;
};
function codeAppReadFilesTool(context) {
  return {
    name: "code_app_read_files",
    title: "Read Code Mode Files",
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: "Read a Code mode project. Without paths, lists its files; with paths, returns their contents (app.json, frontend/...). Edits saved in the ToolJet Code panel since the last install are brought into the project first." + USER_WORDS,
    inputSchema: { app_id: APP_ID, name: PROJECT_NAME, version_id: VERSION_ID, paths: external_exports.array(external_exports.string()).optional() },
    handler: inScope(context, async (args) => {
      try {
        const dir = await locateProject(args, "read");
        return await onProject(dir, async () => {
          await followRequestVersion(dir, args.version_id, "read");
          if (!args.version_id && !freshProjects.has(dir))
            await followDraft(dir);
          const sync = !freshProjects.has(dir) ? await ensureFresh(dir) : syncedRecently(dir) ? {} : await syncEditorEdits(dir);
          if (!args.paths?.length)
            return ok({ project_dir: dir, ...sync, files: listFiles(dir) });
          const read = args.paths.map((p) => {
            const full = insideProject(dir, p);
            const rel = relative(dir, full).split(sep).join("/");
            return { p, rel, content: readFileSync(full, "utf8") };
          });
          for (const { rel, content } of read)
            rememberFile(dir, rel, content, "read");
          const files = Object.fromEntries(read.map(({ p, content }) => [p, content]));
          return ok({ project_dir: dir, ...sync, files });
        });
      } catch (err) {
        return fail(err);
      }
    })
  };
}
var testsStoredCode = () => process.env.MCP_APP_TEST_STORED_CODE === "1";
var LEFT_OUT_OF_STORED_COPY = /* @__PURE__ */ new Set(["before-pull", "agent-writes.json", "source.json"]);
var copiedToStoredCopy = (dir) => (src) => {
  const rel = relative(dir, src);
  const parts = rel.split(sep);
  if (parts.includes("node_modules"))
    return false;
  if (rel === "dist" || rel === join("frontend", "dist"))
    return false;
  return !(parts[0] === ".tooljet" && LEFT_OUT_OF_STORED_COPY.has(parts[1] ?? ""));
};
async function withStoredCodeCopy(dir, work, versionId) {
  const copy = mkdtempSync(join(tmpdir(), "tj-stored-tests-"));
  try {
    cpSync(dir, copy, { recursive: true, filter: copiedToStoredCopy(dir) });
    const deps = join(dir, "frontend", "node_modules");
    if (existsSync(deps))
      symlinkSync(deps, join(copy, "frontend", "node_modules"), "dir");
    if (versionId)
      await followRequestVersion(copy, versionId, "read");
    else
      await followDraft(copy);
    const sync = await syncEditorEdits(copy, { force: true });
    if (sync.sync_warning)
      throw new Error(`The stored code could not be taken for the tests. ${sync.sync_warning}`);
    return await work(copy);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}
async function runLocalTests(slotRoot, dir, filter, run3 = runAppTests) {
  const result = await withTestSlot(slotRoot, () => run3(dir, { filter }));
  return result ?? { status: "runner_unavailable", durationMs: 0, tests: [], blockedRequests: [], error: "Too many test runs are in progress on this server. Try again in a minute." };
}
async function runServiceTests(slotRoot, workspaceId, dir, filter, run3 = runTestsInService) {
  const result = await withServiceTestSlot(slotRoot, workspaceId, () => run3(dir, filter));
  return result ?? { status: "runner_unavailable", durationMs: 0, tests: [], blockedRequests: [], error: "Too many test runs are in progress for this workspace. Try again when one finishes." };
}
var NO_APP_TESTS_PLAN = "This workspace's plan does not include App Tests, so no tests were run.";
async function requireAppTestsPlan(appId, requestedId) {
  let inPlan = false;
  try {
    const versionId = requestedId ?? (appId ? (await requestEditingVersion(appId))?.id : void 0);
    const check = current().client.appTestsInPlan;
    if (appId && versionId && check)
      inPlan = await check(appId, versionId) === true;
  } catch {
    throw new Error("ToolJet could not confirm that this workspace's plan includes App Tests, so no tests were run.");
  }
  if (!inPlan)
    throw new Error(NO_APP_TESTS_PLAN);
}
function runAppTestsTool(context) {
  return {
    name: "run_app_tests",
    title: "Run App Tests",
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    description: "Run a Code mode app's tests (frontend/src/**/*.test.tsx) in a sandboxed DOM (jsdom) with no network. Tests import from '@tooljet/app-test': test, describe, expect, render, screen, userEvent, waitFor, and mockQuery(name, { data } | { error } | (params) => data) / queryCalls(name) for queries. Every query a test reaches must be mocked; an unmocked query fails the test. Returns each test with passed/failed and the failure message. When a test fails, fix the app, not the test: change a test only when the user asked for different behavior." + USER_WORDS,
    inputSchema: {
      app_id: APP_ID,
      name: PROJECT_NAME,
      version_id: VERSION_ID,
      filter: external_exports.array(external_exports.object({ file: external_exports.string().describe("Test file path, e.g. frontend/src/__tests__/Form.test.tsx"), name: external_exports.string().optional().describe("Exact test name; omit to run the whole file") })).max(50).optional().describe("Only these test files or tests; omit to run every test")
    },
    handler: inScope(context, async (args) => {
      try {
        const dir = await locateProject(args, "read");
        if (buildServiceUrl())
          await requireAppTestsPlan(args.app_id ?? appIdOf(dir), args.version_id);
        const runIn = async (at) => {
          const codeHash = testedCodeHash(at);
          const run3 = buildServiceUrl() ? await runServiceTests(baseRoot(), `${current().deployment}.${current().workspace}`, at, args.filter) : await runLocalTests(baseRoot(), at, args.filter);
          return { ...run3, codeHash };
        };
        if (testsStoredCode())
          return await withStoredCodeCopy(dir, async (copy) => ok({ project_dir: dir, ...await runIn(copy) }), args.version_id);
        return await onProject(dir, async () => {
          if (args.version_id)
            await followRequestVersion(dir, args.version_id, "read");
          else if (!freshProjects.has(dir))
            await followDraft(dir);
          const sync = !freshProjects.has(dir) ? await ensureFresh(dir) : syncedRecently(dir) ? {} : await syncEditorEdits(dir);
          return ok({ project_dir: dir, ...sync, ...await runIn(dir) });
        });
      } catch (err) {
        return fail(err);
      }
    })
  };
}
function ensureAppTestTypes(dir, written) {
  if (!written.some((rel2) => TEST_FILE.test(rel2)))
    return void 0;
  const rel = "frontend/src/app-test.d.ts";
  const full = join(dir, rel);
  if (existsSync(full))
    return void 0;
  const content = readFileSync(appTestTypesPath(), "utf8");
  writeFileSync(full, content);
  return { rel, content };
}
function codeAppWriteFilesTool(context) {
  return {
    name: "code_app_write_files",
    title: "Write Code Mode Files",
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    description: "Write into a Code mode project: app.json (name and routes [{id, path, title}]; its codePage stays as the scaffold set it), frontend/styles/theme.css (tokens), frontend/styles/global.css (page-wide rules and library overrides) and anything under frontend/src/. To change an existing file, read it first (code_app_read_files) and pass edits: [{ path, find, replace }] with the exact text to change, copied with its quotes; a find whose whole lines differ from the file only in indentation still lands in a file not edited since you read it (the replace is indented to fit), and one that occurs several times needs near_line (the line of the one to change) or replace_all: true; a file you wrote in this build needs no read first, and before the first install may be sent whole again. files: [{ path, content }] is for new files and for replacing a file still as the template left it, or for a rewrite the request needs (then rewrite: true, as well as the files). A write to a file that changed in the ToolJet editor since you read it is refused: read it again and apply your change to what is there. Read data with useAppQuery from ../tooljet.gen; write by awaiting a query's run({ ...parameters }); route with AppRouter, react-router <Routes>/<Route> whose paths are exactly app.json's, and routePath(id, params). A type_check in the result lists the project's type errors after this write: fix them before code_app_build. Then code_app_build." + USER_WORDS,
    inputSchema: {
      app_id: APP_ID,
      name: PROJECT_NAME,
      version_id: VERSION_ID,
      files: external_exports.array(external_exports.object({ path: external_exports.string(), content: external_exports.string() })).max(40).optional(),
      edits: external_exports.array(external_exports.object({
        path: external_exports.string(),
        // Together can suppress escapes for quotes and line breaks when minLength is set.
        // placeEdit checks for an empty find.
        find: external_exports.string(),
        replace: external_exports.string(),
        near_line: external_exports.number().int().positive().optional().describe("When the find occurs several times: the line of the one to change (the nearest is changed)"),
        replace_all: external_exports.boolean().optional().describe("Change every place the find occurs")
      })).max(60).optional().describe("Targeted changes to existing files: each find must appear once in the file as it is now, unless near_line or replace_all says which"),
      rewrite: external_exports.boolean().optional().describe("Allow files to replace most of an existing file (only when the request needs it)")
    },
    handler: inScope(context, async (args) => {
      try {
        const dir = await locateProject(args, "edit");
        return await onProject(dir, async () => {
          if (!args.files?.length && !args.edits?.length)
            throw new Error(`Nothing was written: this call had no files and no edits, so it sent no code${args.rewrite ? " (rewrite: true only allows a rewrite, it carries none)" : ""}. Send the code in this call: files: [{ path, content }] with the whole file, or edits: [{ path, find, replace }].`);
          await followRequestVersion(dir, args.version_id, "edit");
          if (!args.version_id && !freshProjects.has(dir))
            await followDraft(dir);
          const first = await ensureFresh(dir);
          const sync = first.editor_edits || first.sync_warning ? first : await syncEditorEdits(dir);
          const next = /* @__PURE__ */ new Map();
          const current2 = (rel, full) => next.get(rel)?.content ?? (existsSync(full) ? readFileSync(full, "utf8") : void 0);
          const stale2 = (rel, full) => {
            if (next.has(rel) || !existsSync(full))
              return void 0;
            const known = lastRead(dir, rel)?.hash;
            if (!known)
              return `${rel} has not been read in this build: read it with code_app_read_files first`;
            if (known !== sha(readFileSync(full, "utf8")))
              return `${rel} changed on ToolJet (an edit in the editor) since you read it: read it again and apply your change to what is there now`;
            return void 0;
          };
          const refusals = [];
          const edited = /* @__PURE__ */ new Set();
          for (const file of args.files ?? []) {
            const full = editable(dir, file.path);
            const rel = relative(dir, full).split(sep).join("/");
            const why = stale2(rel, full);
            if (why)
              refusals.push(why);
            const before = current2(rel, full);
            const stillTemplate = before !== void 0 && scaffoldHashes.get(readKey(dir, rel)) === sha(before);
            const ownFile = before !== void 0 && nothingStored.has(dir) && lastRead(dir, rel)?.ownWrite === sha(before);
            if (!why && before !== void 0 && !args.rewrite && !stillTemplate && !ownFile && isRewrite(before, file.content))
              refusals.push(`${rel}: this replaces most of the file; change only what the request needs with edits (find/replace), or, if the request really is a rewrite, send these files again with rewrite: true in the same call`);
            next.set(rel, { full, content: file.content });
          }
          const notes = [];
          const unchanged = /* @__PURE__ */ new Map();
          let stretches = 0;
          for (const edit of args.edits ?? []) {
            const full = editable(dir, edit.path);
            const rel = relative(dir, full).split(sep).join("/");
            if (!edit.find) {
              refusals.push(`${rel}: the find is empty: send the text to change, copied from the file as it is now.`);
              continue;
            }
            if (edit.find === edit.replace) {
              unchanged.set(rel, (unchanged.get(rel) ?? 0) + 1);
              continue;
            }
            const why = stale2(rel, full);
            if (why) {
              refusals.push(why);
              continue;
            }
            const before = current2(rel, full);
            if (before === void 0) {
              refusals.push(`${rel} does not exist: create it with files`);
              continue;
            }
            if (next.has(rel) && !before.includes(edit.find) && existsSync(full) && readFileSync(full, "utf8").includes(edit.find)) {
              refusals.push(`${rel}: the find text appears 0 times now: this call's own earlier change to the file already took these lines away. Make the two one edit, or take this find from what that change wrote.`);
              continue;
            }
            const placed = placeEdit(before, edit, {
              showLines: stretches < 3,
              changedInCall: next.has(rel),
              movedSinceRead: lastRead(dir, rel)?.moved
            });
            if ("refusal" in placed) {
              if (/ Lines \d+-\d+ as /.test(placed.refusal))
                stretches++;
              refusals.push(`${rel}: ${placed.refusal}`);
              continue;
            }
            if (placed.note)
              notes.push(`${rel}: ${placed.note}`);
            if (placed.content !== before) {
              next.set(rel, { full, content: placed.content });
              edited.add(rel);
            }
          }
          if (refusals.length)
            return fail(new Error("Not written:\n" + refusals.map((r) => `- ${r}`).join("\n")));
          if (!next.size && !notes.length)
            throw new Error("Nothing was written: every edit of this call has the same find and replace, so none changes anything. Put the new text in replace.");
          for (const [rel, n] of unchanged)
            notes.push(`${rel}: skipped ${n === 1 ? "an edit whose find and replace are" : `${n} edits whose find and replace are`} the same (no change)`);
          if (!next.size)
            return ok({ project_dir: dir, ...sync, written: [], notes });
          noteWrite(dir);
          const written = [];
          for (const [rel, entry] of next) {
            const { full } = entry;
            let { content } = entry;
            const sent = content;
            if (rel === "app.json") {
              const keptPage = keepCodePage(full, content);
              content = keptPage.content;
              if (keptPage.note)
                notes.push(keptPage.note);
            }
            mkdirSync(dirname(full), { recursive: true });
            writeFileSync(full, content);
            rememberFile(dir, rel, content, edited.has(rel) || content !== sent ? "edit" : "write");
            written.push(rel);
          }
          const testTypes = ensureAppTestTypes(dir, written);
          if (testTypes) {
            rememberFile(dir, testTypes.rel, testTypes.content, "write");
            written.push(testTypes.rel);
          }
          const types = await typeCheckAfterWrite(dir, written).catch(() => void 0);
          return ok({ project_dir: dir, ...sync, written, ...notes.length ? { notes } : {}, ...types ? { type_check: types } : {} });
        });
      } catch (err) {
        return fail(err);
      }
    })
  };
}
var VERSION_PIN = join(".tooljet", "version-pin.json");
var switchedVersion = /* @__PURE__ */ new Set();
var readJsonFile = (file) => {
  try {
    const value = JSON.parse(readFileSync(file, "utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? value : void 0;
  } catch {
    return void 0;
  }
};
var editingVersionKey = (appId) => {
  const active = current();
  return `${active.deployment}\0${active.workspace}\0${appId}\0${currentBranchId() ?? ""}`;
};
function rememberEditingVersion(appId, app) {
  const editing = app?.editing_version ?? app?.editingVersion;
  const type = String(editing?.version_type ?? editing?.versionType ?? "").toLowerCase();
  const version = typeof editing?.id === "string" ? { id: editing.id, name: String(editing.display_name ?? editing.displayName ?? editing.name ?? editing.id), branch: type === "branch" } : void 0;
  current().versions.set(editingVersionKey(appId), { at: Date.now(), version });
  return version;
}
async function requestEditingVersion(appId) {
  const known = current().versions.get(editingVersionKey(appId));
  if (known && Date.now() - known.at < grantTtlMs())
    return known.version;
  return rememberEditingVersion(appId, await current().client.getApp(appId));
}
async function requestedVersion(appId, versionId, need) {
  const active = current();
  const key = `${editingVersionKey(appId)}\0${versionId.toLowerCase()}`;
  let known = active.versions.get(key);
  if (!known || Date.now() - known.at >= grantTtlMs()) {
    if (!active.client.getAppSummary)
      throw new Error(`ToolJet could not confirm version ${versionId} of app ${appId}, so nothing was changed.`);
    const summary = await readVersionForWrite(active.client, appId, versionId);
    known = { at: Date.now(), version: { id: summary.version_id ?? versionId, name: summary.version_id ?? versionId, branch: false }, frozen: summary.editor_frozen === true };
    active.versions.set(key, known);
  }
  if (need === "edit" && known.frozen)
    throw new Error(`Version ${versionId} of app ${appId} is released or locked, so its code cannot be changed. Nothing was changed.`);
  return known.version;
}
async function followRequestVersion(dir, versionId, need = "read") {
  const file = join(dir, "app.json");
  const app = readJsonFile(file);
  if (typeof app?.appId !== "string")
    return false;
  const markerFile = join(dir, VERSION_PIN);
  const ours = readJsonFile(markerFile)?.versionId;
  const branchId = currentBranchId();
  let want;
  let editingId;
  if (versionId) {
    want = await requestedVersion(app.appId, versionId, need);
  } else {
    if (!branchId && typeof ours !== "string")
      return switchedVersion.has(dir);
    const editing = await requestEditingVersion(app.appId);
    if (branchId && !editing)
      throw new Error(`ToolJet has no draft of app ${app.appId} on this request's branch, so nothing was changed. Open the app on that branch in ToolJet, then try again.`);
    if (!editing?.branch && typeof ours !== "string")
      return switchedVersion.has(dir);
    want = editing?.branch ? editing : void 0;
    editingId = editing?.id;
  }
  const pinned = app.version?.id;
  let next = app;
  if (want) {
    if (typeof pinned !== "string" || !sameVersionId(pinned, want.id))
      next = { ...app, version: { id: want.id, name: want.name } };
    if (typeof ours !== "string" || !sameVersionId(ours, want.id)) {
      mkdirSync(dirname(markerFile), { recursive: true });
      writeFileSync(markerFile, JSON.stringify({ versionId: want.id }) + "\n");
    }
  } else {
    if (pinned === ours) {
      next = { ...app };
      delete next.version;
    }
    rmSync(markerFile, { force: true });
  }
  if (next !== app)
    writeFileSync(file, JSON.stringify(next, null, 2) + "\n");
  const nextPin = next.version?.id;
  const target = want ? want.id : typeof nextPin === "string" ? nextPin : editingId;
  const recorded = readJsonFile(join(dir, ".tooljet", "source.json"))?.versionId;
  const local = typeof recorded === "string" ? recorded : pinned;
  if (typeof local !== "string" || typeof target !== "string" || sameVersionId(local, target))
    return switchedVersion.has(dir);
  switchedVersion.add(dir);
  freshProjects.delete(dir);
  lastSynced.delete(dir);
  nothingStored.delete(dir);
  for (const map of [fileReaders, scaffoldHashes]) {
    for (const key of map.keys())
      if (key.startsWith(`${dir}\0`))
        map.delete(key);
  }
  return true;
}
async function followDraft(dir) {
  let pinned;
  try {
    pinned = JSON.parse(readFileSync(join(dir, "app.json"), "utf8")).version;
  } catch {
    return void 0;
  }
  if (!pinned?.id)
    return void 0;
  const list = await cli(dir, ["app", "checkout", "--list"], 6e4);
  const line = list.output.split("\n").find((l) => l.trimStart().startsWith("*") && l.includes(pinned.id));
  if (list.code !== 0 || !line || /\bdraft\b/i.test(line))
    return void 0;
  const moved = await cli(dir, ["app", "checkout", "--editing"], 6e4);
  if (moved.code !== 0)
    throw new Error(`The app's draft could not be opened: ${moved.output.trim().slice(0, 500)}`);
  return `${pinned.name ?? "The pinned version"} is saved, so the code now goes into the app's draft.`;
}
var STYLESHEET = "frontend/src/styles/globals.css";
var IMPORT_RE = /(?:^|[\s;])import\s+(?:[^'"]*?from\s+)?['"]([^'"]+\.css)['"]/gm;
function nativeSelects(dir) {
  const src = join(dir, "frontend", "src");
  if (!existsSync(join(src, "components", "ui", "select.tsx")))
    return [];
  return listFiles(src).filter((rel) => rel.endsWith(".tsx") && !rel.startsWith("components/")).flatMap((rel) => readFileSync(join(src, rel), "utf8").split("\n").flatMap((line, i) => /<select[\s>]/.test(line) ? [`frontend/src/${rel}:${i + 1}`] : []));
}
function keepCodePage(full, content) {
  if (!existsSync(full))
    return { content };
  let before;
  let after;
  try {
    before = JSON.parse(readFileSync(full, "utf8"));
    after = JSON.parse(content);
  } catch {
    return { content };
  }
  const kept = before.codePage;
  if (!kept || typeof kept.handle !== "string")
    return { content };
  const sent = after.codePage;
  if (sent && sent.handle === kept.handle && sent.name === kept.name)
    return { content };
  const note = sent ? `app.json: codePage kept as "${kept.handle}" (the app's home page, which people open); the code cannot move to "${String(sent.handle)}". Change the name and routes only.` : void 0;
  return { content: JSON.stringify({ ...after, codePage: kept }, null, 2) + "\n", note };
}
function badRouteHandles(dir) {
  const file = join(dir, "app.json");
  if (!existsSync(file))
    return [];
  const routes = JSON.parse(readFileSync(file, "utf8")).routes ?? [];
  return routes.map((route) => String(route.id)).filter((id) => !/^[a-z0-9][a-z0-9-]*$/.test(id)).map((id) => `app.json: route id "${id}" is not a valid handle: use lowercase letters, numbers and hyphens, such as "${id.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+/, "") || "page"}"`);
}
var SDK_DECLARED = /declare\s+module\s+['"]@tooljet\/custom-component-sdk['"]/;
function sdkRedeclared(dir) {
  const src = join(dir, "frontend", "src");
  if (!existsSync(src))
    return [];
  return listFiles(src).filter((rel) => /\.tsx?$/.test(rel) && rel !== "tooljet.gen.ts" && SDK_DECLARED.test(readFileSync(join(src, rel), "utf8"))).map((rel) => `frontend/src/${rel}: declares @tooljet/custom-component-sdk itself, which hides the SDK's real types; write the file without that declaration (the SDK has its own types), then fix what the build reports`);
}
function missingStylesheet(dir) {
  const sheet = join(dir, STYLESHEET);
  if (!existsSync(sheet))
    return void 0;
  const src = join(dir, "frontend", "src");
  for (const rel of listFiles(src)) {
    if (!/\.(tsx?|jsx?)$/.test(rel) || rel.startsWith("components/"))
      continue;
    const file = join(src, rel);
    const code = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const m of code.matchAll(IMPORT_RE)) {
      if (resolve(dirname(file), m[1]) === sheet)
        return void 0;
    }
  }
  return "frontend/src/App/index.tsx: the app's stylesheet is not imported, so every screen renders unstyled (no Tailwind, no theme colours). Add `import '../styles/globals.css';` back with the other imports at the top of App/index.tsx.";
}
async function browserUserQueries(appId) {
  if (!appId)
    return [];
  try {
    const summary = await current().client.getAppSummary?.(appId);
    return summary ? browserUserQueryProblems({ data_queries: summary.queries }).map((line) => `query check: ${line}`) : [];
  } catch {
    return [];
  }
}
function codeAppBuildTool(context) {
  return {
    name: "code_app_build",
    title: "Build Code Mode App",
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: "Refresh the typed hooks from the app's current queries (tooljet app pull), build the app's code (TypeScript, Tailwind, manifest), and check it against the app (tooljet app check: every useAppQuery name, route, link and page must exist) and the security scan (code rules such as external fetch, eval and token storage; secrets; vendored code). Returns ok and every error (errors: one line each, with the code and often the fix), native control and security finding to fix; fix every one in one round of writes. Repeat write and build until ok, then code_app_install." + USER_WORDS,
    inputSchema: { app_id: APP_ID, name: PROJECT_NAME, version_id: VERSION_ID },
    handler: inScope(context, async (args) => {
      try {
        const dir = await locateProject(args, "edit");
        return await onProject(dir, async () => ok(await buildProject(dir, args.app_id, args.version_id)));
      } catch (err) {
        return fail(err);
      }
    })
  };
}
async function buildProject(dir, appId, versionId) {
  await followRequestVersion(dir, versionId, "edit");
  const followed = versionId ? void 0 : await followDraft(dir);
  const sync = await ensureFresh(dir);
  const unstored = removeUnstoredSource(dir);
  await copySdkIn(dir);
  const escaped = removeEscapingLinks(dir);
  const started = Date.now();
  const pull = await cli(dir, ["app", "pull"]);
  devBuilt.delete(dir);
  const build = buildServiceUrl() ? await buildInService(dir, "production") : await cli(join(dir, "frontend"), ["library", "build", ...installReuse() ? ["--env", "development"] : []]);
  const tsErrors = Number(/TypeScript compiled \((\d+) errors\)/.exec(build.output)?.[1] ?? (build.code === 0 ? 0 : 1));
  const problems = build.code === 0 && tsErrors === 0 ? [] : parseBuildProblems(build.output);
  const check = await cli(dir, ["app", "check", "--offline", "--json"]);
  const report = parseReport(check.output);
  const unstyled = missingStylesheet(dir);
  const selects = nativeSelects(dir);
  const handles = badRouteHandles(dir);
  const serverUser = await browserUserQueries(appId ?? appIdOf(dir));
  const extra = [...handles, ...unstyled ? [unstyled] : [], ...sdkRedeclared(dir), ...serverUser, ...escaped ? [escaped.message] : []];
  const okBuild = pull.code === 0 && build.code === 0 && tsErrors === 0 && check.code === 0 && !extra.length;
  if (okBuild)
    prefetchFullScan(dir);
  if (okBuild && installReuse())
    devBuilt.set(dir, projectHash(dir));
  return {
    ...followed ? { draft: followed } : {},
    ...sync.before_pull_copy ? { before_pull_copy: sync.before_pull_copy } : {},
    ...unstored.length ? { removed_unstored: { files: unstored, note: "Removed: never stored with the app or scanned. Put code under frontend/src without node_modules or dot names, and add packages with code_app_add_dependency." } } : {},
    ok: okBuild,
    build_ms: Date.now() - started,
    pull: pull.code === 0 ? "typed hooks refreshed" : pull.output.trim(),
    typescript_errors: tsErrors,
    // Every error on one line, with the code it is on and, for the mistakes that recur, the fix (codeTypeErrors.ts);
    // the raw output only when it holds no error this can read.
    ...problems.length ? { errors: formatProblems(problems) } : {},
    build_output: build.code === 0 && tsErrors === 0 ? build.output.trim().split("\n").slice(-6).join("\n") : problems.length ? buildSummary(build.output) : build.output.trim().slice(0, 12e3),
    check: report?.problems ? [...extra, ...report.problems.map((p) => `${p.file}:${p.line}  ${p.message}`)] : extra.length ? [...extra, check.output.trim().slice(0, 6e3)] : check.output.trim().slice(0, 6e3),
    ...selects.length ? { native_controls: { fix: "Use Select from components/ui/select instead of a native <select>.", at: selects } } : {},
    // jsx-a11y recommended rules, warnings only (tooljet app check); fix them when they are cheap to fix.
    a11y_warnings: report?.accessibility?.length ?? Number(/(\d+) accessibility warnings?/.exec(check.output)?.[1] ?? 0),
    // The build reports the offline scan. Installation uses the full scan's gate.
    security: securitySummary(report?.security)
  };
}
var concreteRoute = (path) => path.replace(/:[A-Za-z_][\w]*/g, "1");
function routesToCheck(dir) {
  let routes = [];
  try {
    routes = JSON.parse(readFileSync(join(dir, "app.json"), "utf8")).routes ?? [];
  } catch {
    routes = [];
  }
  const paths = routes.map((route) => typeof route.path === "string" && route.path.startsWith("/") ? concreteRoute(route.path) : void 0).filter((path) => Boolean(path));
  return [...new Set(paths.length ? paths : ["/"])].sort((a, b) => a === "/" ? -1 : b === "/" ? 1 : 0);
}
async function renderRoutes(render, appId, routes, widths, concurrency) {
  const jobs = routes.flatMap((route) => widths.map((width) => ({ route, width })));
  const out = new Array(jobs.length);
  let next = 0;
  const worker = async () => {
    for (let index = next++; index < jobs.length; index = next++) {
      const { route, width } = jobs[index];
      const result = await render({ app_id: appId, route, ...width !== 1280 ? { viewport_width: width } : {} });
      const text2 = result.content?.[0]?.text ?? "";
      let parsed;
      try {
        parsed = JSON.parse(text2);
      } catch {
        parsed = void 0;
      }
      out[index] = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? { route, width, ...parsed } : { route, width, ok: false, error: text2.replace(/^Error:\s*/, "").slice(0, 500) };
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, jobs.length)) }, worker));
  return out;
}
function codeAppInstallTool(context, options = {}) {
  return {
    name: "code_app_install",
    title: "Install Code Mode App",
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: "Upload the app's code (tooljet app dev --once --source platform): it creates or updates the app's Code mode page, one hidden page per route (set each route's page permissions on it) and the component that runs the code, points the app version at this code as a Live preview, and stores the source on ToolJet so the Code panel can edit it. Build first. Installs when the full security scan passes, including when it reports nonblocking warnings. Returns the editor URL. If it says the source was edited in the ToolJet editor, call code_app_read_files to bring those edits down, reapply your change, and install again. verify: true makes it one check round: the build (as code_app_build; on any error it stops there, not installed, listing every error), the install, then the render check of every route in app.json (each once, at 1280 px unless widths says otherwise), in one report: build, install, render [{ route, width, ok, pages: [{ findings, accessibility }] }]. This is the last step of a build or edit: saving the app version (release_app saves a draft first) freezes the code." + USER_WORDS,
    inputSchema: {
      app_id: APP_ID,
      name: PROJECT_NAME,
      version_id: VERSION_ID,
      verify: external_exports.boolean().optional().describe("Build, install and render-check every route, in this one call"),
      widths: external_exports.array(external_exports.number().int().min(320).max(2560)).min(1).max(3).optional().describe("verify: the widths to check, default [1280]; add 375 and 768 only when phones or tablets were asked for"),
      routes: external_exports.array(external_exports.string().regex(/^\/[A-Za-z0-9_\-\/.]*$/)).min(1).max(12).optional().describe("verify: the paths to open, default every route in app.json with each :param as 1 (e.g. only the routes that failed)")
    },
    handler: inScope(context, async (args) => {
      try {
        const dir = await locateProject(args, "edit");
        return await onProject(dir, async () => {
          if (!args.verify) {
            const installed2 = await installProject(dir, args.version_id);
            return installed2 instanceof Error ? fail(installed2) : ok(installed2);
          }
          const built = await buildProject(dir, args.app_id, args.version_id);
          if (!built.ok) {
            return ok({
              ...built,
              installed: false,
              next: "Not installed: the build has errors. Fix every one in one round of writes, then code_app_install with verify: true again."
            });
          }
          const installed = await installProject(dir, args.version_id);
          if (installed instanceof Error)
            return fail(installed);
          const appId = args.app_id ?? appIdOf(dir);
          const build = {
            ok: true,
            build_ms: built.build_ms,
            typescript_errors: 0,
            a11y_warnings: built.a11y_warnings,
            ...built.native_controls ? { native_controls: built.native_controls } : {}
          };
          if (!options.render || !appId)
            return ok({ ...installed, installed: true, build, render: "not available here: rendering is unverified" });
          const routes = args.routes?.length ? [...new Set(args.routes)] : routesToCheck(dir);
          const widths = args.widths?.length ? [...new Set(args.widths)] : [1280];
          const render = await renderRoutes(options.render, appId, routes, widths, options.renderConcurrency ?? 2);
          const failing = render.filter((entry) => entry.ok !== true).map((entry) => `${entry.route} at ${entry.width} px`);
          return ok({
            ...installed,
            installed: true,
            build,
            render_ok: failing.length === 0,
            render,
            next: failing.length ? `Fix what the render check found on ${failing.join(", ")} in one round of writes, then code_app_install with verify: true and routes set to those paths.` : "Built, installed, and every route renders cleanly."
          });
        });
      } catch (err) {
        return fail(err);
      }
    })
  };
}
async function installProject(dir, versionId) {
  const t0 = Date.now();
  const lap = {};
  await followRequestVersion(dir, versionId, "edit");
  const followed = versionId ? void 0 : await followDraft(dir);
  const sync = await ensureFresh(dir);
  lap.sync_ms = Date.now() - t0;
  nothingStored.delete(dir);
  const dependencies = dependencyRefusal(dir, "The install");
  if (dependencies)
    return new Error(`Not installed: ${dependencies.message}`);
  const unstored = removeUnstoredSource(dir);
  const unstyled = missingStylesheet(dir);
  if (unstyled)
    return new Error(`Not installed: ${unstyled} Then code_app_build and install again.`);
  const check = await fullScan(dir);
  lap.scan_ms = Date.now() - t0 - lap.sync_ms;
  lap.scan_reused = check.reused ? 1 : 0;
  const security = parseReport(check.output)?.security;
  if (!security || security.error)
    throw new Error(`The security scan did not run, so nothing was installed: ${security?.error ?? check.output.trim().slice(0, 2e3)}`);
  if (security.gate === "fail") {
    const details = [
      ...(security.findings ?? []).filter((f) => f.blocking).map((f) => `${f.severity.toUpperCase()} ${f.ruleId} ${f.package ?? f.location}: ${f.message}`),
      ...(security.notRun ?? []).map((check2) => `Check did not run: ${check2.id}${check2.reason ? ` (${check2.reason})` : ""}`)
    ];
    return new Error([
      "Not installed: the security scan blocked installation. If you cannot resolve the blocker, stop and tell the user.",
      ...details
    ].join("\n"));
  }
  if (security.gate !== "pass")
    return new Error("Not installed: the security scan did not report a pass or fail decision.");
  let prebuilt = [];
  if (buildServiceUrl()) {
    const built = await buildInService(dir, "development");
    if (built.code !== 0)
      throw new Error(built.output.trim());
    prebuilt = ["--prebuilt", join(dir, "frontend", "dist")];
  } else if (installReuse() && devBuilt.get(dir) === projectHash(dir) && existsSync(join(dir, "frontend", "dist", "manifest.json"))) {
    prebuilt = ["--prebuilt", join(dir, "frontend", "dist"), "--no-scan"];
  }
  devBuilt.delete(dir);
  const devStarted = Date.now();
  const result = await cli(dir, ["app", "dev", "--once", "--source", "platform", ...prebuilt]);
  lap.dev_ms = Date.now() - devStarted;
  lap.prebuilt = prebuilt.length ? 1 : 0;
  if (result.code !== 0)
    throw new Error(result.output.trim());
  clearAgentWrites(dir);
  const copies = beforePullCopies(dir);
  return {
    ...followed ? { draft: followed } : {},
    ...sync.editor_edits ? { editor_edits: sync.editor_edits } : {},
    ...sync.sync_warning ? { sync_warning: sync.sync_warning } : {},
    ...unstored.length ? { removed_unstored: unstored } : {},
    ...copies.length ? { before_pull_copies: { kept: copies, note: "Copies of local files a pull of ToolJet's code replaced (newest first, the last 3 kept); read one with code_app_read_files to recover a change." } } : {},
    linked: true,
    ...process.env.MCP_CODE_INSTALL_TIMINGS === "1" ? { timings: { ...lap, total_ms: Date.now() - t0 } } : {},
    editor_url: /Open: (\S+)/.exec(result.output)?.[1] ?? null,
    output: result.output.trim(),
    security: securitySummary(security)
  };
}
function codeAppAddDependencyTool(context) {
  return {
    name: "code_app_add_dependency",
    title: "Add Code Mode Dependency",
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: "Add npm packages to a Code mode app (frontend/package.json is not writable otherwise). Each package is vetted first (tooljet app vet: malware, known vulnerabilities, versions published in the last 7 days, licence, workspace blocklist); when any fails, nothing is written and the findings say why: pick another version or package. Passing packages are pinned to the exact version vetted and installed without install scripts. Prefer what the template already has (shadcn, Tailwind, lucide-react). To fix a vulnerable package, pass it again at a fixed version (upgrade), or pass its replacement and the old name in remove; the lockfile is refreshed through the same install." + USER_WORDS,
    inputSchema: {
      app_id: APP_ID,
      name: PROJECT_NAME,
      version_id: VERSION_ID,
      packages: external_exports.array(external_exports.string().regex(PACKAGE_SPEC)).max(10).describe("name, name@version or name@range, e.g. date-fns@4"),
      remove: external_exports.array(external_exports.string().regex(PACKAGE_NAME)).max(10).optional().describe("package names to take out of frontend/package.json (a replaced package)")
    },
    handler: inScope(context, async (args) => {
      try {
        const dir = await locateProject(args, "edit");
        return await onProject(dir, async () => {
          if (!args.packages.length && !args.remove?.length)
            throw new Error("Pass packages to add, or names to remove.");
          if (await followRequestVersion(dir, args.version_id, "edit"))
            await ensureFresh(dir);
          const local = args.packages.flatMap((spec) => {
            const at = spec.indexOf("@", 1);
            const why = at > 0 ? nonRegistrySpec(spec.slice(at + 1)) : void 0;
            return why ? [`${spec}: ${why}`] : [];
          });
          if (local.length)
            throw new Error(`Not added: ${local.join("; ")}. Pass a registry version or range, such as date-fns@4.`);
          const vet = args.packages.length ? await cli(dir, ["app", "vet", ...args.packages, "--json"]) : { code: 0, output: '{"ok":true,"packages":[]}' };
          const report = parseReport(vet.output);
          if (!report?.packages)
            throw new Error(`The package check did not run, so nothing was added: ${vet.output.trim().slice(0, 2e3)}`);
          if (!report.ok)
            return fail(new Error(`Not added: ${report.packages.map((p) => `${p.name}@${p.version}`).join(", ")} fail${report.packages.length > 1 ? "" : "s"} the package check:
` + (report.findings ?? []).map((f) => `${f.severity.toUpperCase()} ${f.ruleId} ${f.package ?? f.location}: ${f.message}`).join("\n")));
          const vetted = report.packages.flatMap((p) => nonRegistrySpec(p.version) ? [`${p.name}@${p.version}`] : []);
          if (vetted.length)
            throw new Error(`Not added: the package check named ${vetted.join(", ")}, which is not a registry version.`);
          const pkgFile = insideProject(dir, "frontend/package.json");
          const lockFile = insideProject(dir, "frontend/package-lock.json");
          const before = readFileSync(pkgFile, "utf8");
          const lockBefore = existsSync(lockFile) ? readFileSync(lockFile, "utf8") : null;
          const restore = () => {
            writeFileSync(pkgFile, before);
            if (lockBefore !== null)
              writeFileSync(lockFile, lockBefore);
          };
          noteWrite(dir);
          writeFileSync(pkgFile, JSON.stringify(withDependencies(withoutDependencies(JSON.parse(before), args.remove ?? []), report.packages), null, 2) + "\n");
          const regenerated = !manifestProblems(dir).length && lockfileProblems(dir).length > 0;
          if (regenerated)
            rmSync(lockFile, { force: true });
          let install;
          try {
            install = await installDependencies(dir, "Adding the packages");
          } catch (error) {
            restore();
            throw new Error(`${error instanceof Error ? error.message : String(error)}
Nothing was added; package.json restored.`);
          }
          if (install.code !== 0) {
            restore();
            throw new Error(`tooljet app install failed, package.json restored: ${install.output.trim().slice(0, 4e3)}`);
          }
          return ok({
            added: report.packages.map((p) => `${p.name}@${p.version}`),
            ...regenerated ? { lockfile: "The lockfile named packages from outside the registry, so it was written again from the registry." } : {},
            ...args.remove?.length ? { removed: args.remove } : {},
            not_run: (report.notRun ?? []).map((n) => `${n.id}${n.reason ? `: ${n.reason}` : ""}`),
            // Transitive packages come with the install; code_app_build and code_app_install scan the whole lockfile.
            next: "Import the package in frontend/src, then code_app_build."
          });
        });
      } catch (err) {
        return fail(err);
      }
    })
  };
}
createRequire(import.meta.url);
var colorPair = external_exports.object({
  light: external_exports.string().trim().min(1).max(100).describe("Color used in light mode; hex is recommended."),
  dark: external_exports.string().trim().min(1).max(100).describe("Color used in dark mode; hex is recommended.")
}).strict();
var themeDefinition = external_exports.object({
  brand: external_exports.object({
    colors: external_exports.object({
      primary: colorPair,
      secondary: colorPair.optional(),
      tertiary: colorPair.optional()
    }).strict()
  }).strict(),
  text: external_exports.object({
    font: external_exports.string().trim().min(1).max(200),
    colors: external_exports.object({
      primary: colorPair,
      placeholder: colorPair.optional(),
      disabled: colorPair.optional()
    }).strict()
  }).strict(),
  border: external_exports.object({
    radius: external_exports.object({
      default: external_exports.number().nonnegative(),
      small: external_exports.number().nonnegative(),
      large: external_exports.number().nonnegative()
    }).strict(),
    colors: external_exports.object({
      default: colorPair,
      weak: colorPair.optional(),
      disabled: colorPair.optional()
    }).strict()
  }).strict(),
  systemStatus: external_exports.object({
    colors: external_exports.object({
      success: colorPair,
      error: colorPair.optional(),
      warning: colorPair.optional()
    }).strict()
  }).strict(),
  surface: external_exports.object({
    colors: external_exports.object({
      appBackground: colorPair,
      surface1: colorPair,
      surface2: colorPair,
      surface3: colorPair
    }).strict()
  }).strict()
}).strict();
var ACCENT_MENU = [
  { name: "Indigo", hex: "#4F46E5", fits: "software, analytics, internal tools" },
  { name: "Violet", hex: "#7C3AED", fits: "creative, education, product teams" },
  { name: "Fuchsia", hex: "#C026D3", fits: "consumer, beauty, events" },
  { name: "Rose", hex: "#E11D48", fits: "hospitality, retail, food" },
  { name: "Coral", hex: "#EA580C", fits: "logistics, field service, sports" },
  { name: "Amber", hex: "#B45309", fits: "manufacturing, construction, real estate" },
  { name: "Emerald", hex: "#059669", fits: "finance, sustainability, health" },
  { name: "Teal", hex: "#0D9488", fits: "healthcare, travel, operations" },
  { name: "Sky", hex: "#0284C7", fits: "support, IT, aviation, marine" }
];
var MENU_TEXT = ACCENT_MENU.map((a) => `${a.name} ${a.hex} (${a.fits})`).join(", ");
var hsl = (hex2) => {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex2.trim());
  if (!m)
    return null;
  const full = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0)
    return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? (g - b) / d % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
};
var accentWarning = (definition) => {
  const light = definition?.brand?.colors?.primary?.light;
  if (typeof light !== "string")
    return null;
  const c = hsl(light);
  if (!c)
    return null;
  const kind = c.l < 0.22 ? "near-black" : c.s < 0.2 ? "grey" : c.h >= 212 && c.h <= 226 && c.s > 0.75 && c.l >= 0.45 && c.l <= 0.66 ? "the stock blue" : null;
  if (!kind)
    return null;
  return `The theme's primary ${light} is ${kind}, which reads plain. Unless the request names this colour or the brand uses it, pick an accent from the menu by the request's brand, industry or mood: ${MENU_TEXT}. Keep the canvas and neutrals light and lightly tinted toward it.`;
};
var STANDARD_PRIMARY = { brand: { colors: { primary: { light: "#2563EB" } } } };
var here = dirname(fileURLToPath(import.meta.url));
var standardThemeCandidates = [
  resolve(here, "../../data/default-theme.json"),
  resolve(here, "../data/default-theme.json")
];
var standardThemeCache;
function loadStandardTheme() {
  if (!standardThemeCache) {
    const path = standardThemeCandidates.find((candidate) => existsSync(candidate));
    if (!path) {
      throw new Error(`standard theme file not found (looked in ${standardThemeCandidates.join(", ")})`);
    }
    standardThemeCache = JSON.parse(readFileSync(path, "utf8"));
  }
  return standardThemeCache;
}
var derivedThemeSchema = external_exports.object({
  name: external_exports.string().trim().min(5).max(100),
  definition: themeDefinition
}).strict();
async function resolveTheme(client, choice) {
  const themes2 = await client.listAppThemes();
  if (process.env.MCP_AGENT_PACK_LOOK === "own" && (choice === "standard" || choice === "workspace_default")) {
    const basic = themes2.find((theme) => theme.isBasic && !theme.isDisabled);
    if (basic)
      return basic;
  }
  const wanted = choice === "standard" ? loadStandardTheme() : typeof choice === "object" ? choice : void 0;
  if (wanted) {
    const existing = themes2.find((theme) => theme.name === wanted.name && !theme.isDisabled);
    if (existing)
      return existing;
    return client.createAppTheme({ name: wanted.name, definition: wanted.definition, isDefault: false });
  }
  const named = themes2.find((theme) => theme.name === choice || theme.id === choice);
  if (!named)
    throw new Error(`Theme "${String(choice)}" is not available in the active workspace.`);
  if (named.isDisabled)
    throw new Error(`Theme "${named.name}" is disabled and cannot be selected.`);
  return named;
}
function createAppTool(client) {
  return {
    name: "create_app",
    title: "Create App",
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      openWorldHint: false
    },
    description: `Create a new ToolJet app with a first version and home page. Returns app_id, version_id, home_page_id, editor_url, viewer_url, datasources_url, app_url (a backward-compatible alias for editor_url), and the theme that was applied. Honor explicit or selected themes first. Otherwise derive a theme from a brand, industry or customer type (see references/themes.md) and pass theme:{name, definition}; include complete brand, text, border, systemStatus and surface tokens with light/dark values, not a font-only or partial definition. It is created once per workspace by name and applied. Otherwise the app gets the standard theme ("ToolJet Modern": neutral greys, hairline borders, 8/6/12 radii, blue primary). Pass theme:"workspace_default" to leave the app on the workspace default, or an existing theme name/id to reuse one. No theme is ever set as the workspace default. If a theme cannot be created (for example a licence gate) the app is still created and the result carries a theme warning. New apps are built in ToolJet UI 2.0 (component_library "ui2", laid out in FlexContainers; on a ToolJet that ships component packs its widgets are the app pack's Lib_<pack>_* types from get_component_catalog, elsewhere the types starting with Shad); pass component_library "ui1" only when the user asks for the classic ToolJet widgets. For a Code mode app (React code, built with the code_app_* tools) pass build_mode "code": the build mode is fixed when the app is created, so an app created without it stays visual. A Code mode app takes no theme, component_library or component_pack (its look lives in its code); call code_app_scaffold with its app_id next.`,
    inputSchema: {
      name: external_exports.string().min(1),
      theme: external_exports.union([external_exports.string().min(1), derivedThemeSchema]).optional(),
      app_mode: external_exports.enum(["light", "dark"]).optional().describe("Open the app in this mode. Pass 'dark' when the request asks for a dark app, so the theme's dark values paint every surface; never paint dark backgrounds by hand on a light-mode app."),
      component_library: external_exports.enum(["ui1", "ui2"]).optional().describe('The component library the app is built in, saved on the app (the components panel lists it). Default "ui2", ToolJet UI 2.0; "ui1" (ToolJet UI 1.0, the native widgets) only when the user asks for it.'),
      library_selection: external_exports.string().optional().describe("Exact picker value published in the workspace catalog; use for a named pack or custom library. It selects the library on its own: a component_library or component_pack sent with it must name the same library."),
      component_pack: external_exports.string().regex(/^[a-z0-9]+$/i).optional().describe(COMPONENT_PACK_DESCRIPTION),
      build_mode: external_exports.enum(["visual", "code"]).optional().describe('How the app is built, fixed at creation. Default "visual" (ToolJet components on the canvas). "code" makes a Code mode app: React code written with the code_app_* tools. Ask the user which they want when the request does not say.')
    },
    async handler(args) {
      try {
        if (args.build_mode === "code") {
          const cliProblem = await codeCliProblem();
          if (cliProblem)
            return fail(new Error(cliProblem));
          const created2 = await client.createApp(args.name, { buildMode: "code" });
          const ignored = ["theme", "app_mode", "component_library", "component_pack", "library_selection"].filter((k) => args[k] !== void 0);
          return ok({
            ...created2,
            ...ignored.length ? { note: `Not applied to a Code mode app: ${ignored.join(", ")}. Its look is set in its code (frontend/styles/theme.css).` } : {},
            next: "code_app_scaffold with this app_id."
          });
        }
        if (typeof args.theme === "object")
          derivedThemeSchema.parse(args.theme);
        const savedLibrary = args.library_selection === void 0 ? savedComponentLibrary(args.component_library ?? "ui2", args.component_pack) : checkedLibrarySelection(args.library_selection, args.component_library, args.component_pack);
        const created = await client.createApp(args.name);
        const componentLibrary = args.component_library ?? "ui2";
        const choice = args.theme ?? "standard";
        const result = {
          ...created,
          component_library: componentLibrary,
          ...args.library_selection ? { library_selection: args.library_selection } : {},
          ...!args.library_selection && componentLibrary === "ui2" && (args.component_pack || defaultPack()) ? { component_pack: (args.component_pack || defaultPack()).toLowerCase() } : {},
          theme: { mode: "workspace_default" }
        };
        const saveLibrary = () => Promise.resolve().then(() => client.updateAppSettings({
          appId: created.app_id,
          versionId: created.version_id,
          globalSettings: { componentLibrary: savedLibrary }
        })).catch((libraryErr) => {
          result.component_library_warning = `Could not save component_library "${savedLibrary}": ${libraryErr instanceof Error ? libraryErr.message : String(libraryErr)}. ` + (args.library_selection ? "Retry update_app_settings on this version before placing components." : "Build in it anyway.");
        });
        if (choice === "workspace_default") {
          await saveLibrary();
          return ok(result);
        }
        const label = typeof choice === "object" ? choice.name : choice;
        try {
          const theme = await resolveTheme(client, choice);
          const appMode = args.app_mode ?? (typeof choice === "object" && paintsDarkCanvasInLightMode(choice.definition) ? "dark" : void 0);
          await client.updateAppSettings({
            appId: created.app_id,
            versionId: created.version_id,
            globalSettings: { theme, componentLibrary: savedLibrary, ...appMode ? { appMode } : {} }
          });
          const mode = choice === "standard" ? "standard" : typeof choice === "object" ? "derived" : "named";
          const accentNote = mode === "standard" ? accentWarning(STANDARD_PRIMARY) : mode === "derived" ? accentWarning(choice.definition) : null;
          result.theme = { mode, id: theme.id, name: theme.name, ...appMode ? { app_mode: appMode } : {}, ...accentNote ? { accent_note: accentNote } : {} };
        } catch (themeErr) {
          await saveLibrary();
          result.theme = {
            mode: "workspace_default",
            warning: `Could not apply theme "${label}": ${themeErr instanceof Error ? themeErr.message : String(themeErr)}. The app was created on the workspace default theme.`
          };
        }
        return ok(result);
      } catch (err) {
        return fail(err);
      }
    }
  };
}
var THEME_LICENCE_USER_MESSAGE = "Custom themes are not included in your current ToolJet plan, so this app uses the workspace default theme. Upgrading your plan enables branded themes; the app can be re-themed in one request afterwards.";
async function applyToApp(client, theme, args, definition) {
  if (!args.app_id || !args.version_id)
    return void 0;
  const mode = args.app_mode ?? (paintsDarkCanvasInLightMode(definition) ? "dark" : void 0);
  await client.updateAppSettings({
    appId: args.app_id,
    versionId: args.version_id,
    globalSettings: { theme, ...mode ? { appMode: mode } : {} }
  });
  return { app_id: args.app_id, version_id: args.version_id, ...mode ? { app_mode: mode } : {} };
}
var hex = (h, s, l) => {
  const channel = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
};
function definitionFromChoices(args) {
  const accent = args.primary ? hsl(args.primary) : null;
  if (!args.primary || !accent)
    return void 0;
  const { h, s: sat, l } = accent;
  const pair = (light, dark, hue = h) => ({ light: hex(hue, light[0], light[1]), dark: hex(hue, dark[0], dark[1]) });
  const base = loadStandardTheme().definition;
  const radius = args.radius ?? base.border.radius.default;
  return {
    brand: {
      colors: {
        primary: { light: args.primary, dark: hex(h, sat, Math.max(l, 0.62)) },
        secondary: pair([0.45, 0.22], [0.4, 0.78]),
        tertiary: pair([0.65, 0.42], [0.65, 0.68], (h + 35) % 360)
      }
    },
    text: {
      font: args.font ?? base.text.font,
      colors: { primary: pair([0.28, 0.13], [0.18, 0.94]), placeholder: pair([0.12, 0.45], [0.1, 0.65]), disabled: pair([0.1, 0.68], [0.08, 0.45]) }
    },
    border: {
      radius: { default: radius, small: Math.max(radius - 2, 0), large: radius + 4 },
      colors: { default: pair([0.22, 0.86], [0.12, 0.24]), weak: pair([0.24, 0.91], [0.12, 0.19]), disabled: pair([0.16, 0.82], [0.1, 0.28]) }
    },
    systemStatus: base.systemStatus,
    surface: {
      colors: {
        appBackground: pair([0.3, 0.965], [0.16, 0.075]),
        surface1: { light: "#ffffff", dark: hex(h, 0.14, 0.11) },
        surface2: pair([0.28, 0.94], [0.13, 0.145]),
        surface3: pair([0.24, 0.9], [0.12, 0.19])
      }
    }
  };
}
function requireValue(value, label) {
  if (value === void 0)
    throw new Error(`manage_theme requires ${label} for this action.`);
  return value;
}
async function readTheme(client, themeId) {
  const theme = (await client.listAppThemes()).find((candidate) => candidate.id === themeId);
  if (!theme)
    throw new Error(`Theme "${themeId}" is not available in the active workspace.`);
  return theme;
}
function manageThemeTool(client) {
  return {
    name: "manage_theme",
    title: "Manage Workspace Theme",
    // list/create/rename are safe, but the same tool also deletes a theme, so the hint covers its widest action.
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: false
    },
    description: "Manage workspace theme objects through ToolJet's typed theme API. Actions: list, create, set_default, update_definition, rename, delete. Definitions contain brand, text, border, systemStatus, and surface tokens with light/dark values. create with app_id and version_id also applies the theme to that app (in app_mode, else in dark mode when its light-mode canvas is dark), so a new app needs no update_app_settings call; create reuses a theme of the same name, so there is no need to list themes first. Delete requires confirm:true after exact-target approval. list returns id, name and flags only; pass include_definitions:true (or theme_id) to get a definition.",
    inputSchema: {
      action: external_exports.enum(["list", "create", "set_default", "update_definition", "rename", "delete"]),
      theme_id: external_exports.string().uuid().optional(),
      name: external_exports.string().trim().min(1).max(100).optional(),
      primary: external_exports.string().regex(/^#[0-9a-fA-F]{6}$/).optional().describe("create: the accent colour as a hex. With font and radius, this is all a theme needs; the rest is derived from its hue"),
      font: external_exports.string().trim().min(1).max(100).optional().describe("create, with primary: one font family name"),
      radius: external_exports.number().min(0).max(32).optional().describe("create, with primary: corner radius in px"),
      definition: themeDefinition.optional(),
      is_default: external_exports.boolean().optional(),
      confirm: external_exports.boolean().optional(),
      include_definitions: external_exports.boolean().optional(),
      app_id: external_exports.string().uuid().optional().describe("create only: apply the theme to this app as well"),
      version_id: external_exports.string().uuid().optional().describe("create only, with app_id: the app version to apply it to"),
      app_mode: external_exports.enum(["light", "dark"]).optional().describe("create only, with app_id: open the app in this mode. Pass 'dark' when the request asks for a dark app: the theme's dark values then paint every surface, and ToolJet's own parts (tables, inputs) draw for them. Never paint dark backgrounds by hand on a light-mode app.")
    },
    async handler(args) {
      try {
        if (args.action === "list") {
          const themes2 = await client.listAppThemes();
          if (args.include_definitions)
            return ok({ themes: themes2 });
          if (args.theme_id) {
            const one = themes2.find((theme) => theme.id === args.theme_id);
            return one ? ok({ themes: [one] }) : fail(new Error(`Theme "${args.theme_id}" not found.`));
          }
          return ok({
            themes: themes2.map(({ id, name, isDefault, isBasic, isDisabled }) => ({ id, name, isDefault, isBasic, isDisabled })),
            note: "Definitions omitted; pass include_definitions:true or theme_id to read one."
          });
        }
        if (args.action === "create") {
          const missing = [
            ...args.name === void 0 ? ['name (at least 5 characters, the brand or app, e.g. "Harbor Ledger")'] : [],
            ...args.definition === void 0 && !definitionFromChoices(args) ? ['primary (the accent as a hex colour, e.g. "#0f766e"; font and radius are optional)'] : []
          ];
          if (missing.length)
            throw new Error(`manage_theme create needs ${missing.join(" and ")}. Send them together in one call.`);
          const name = requireValue(args.name, "name");
          if (name.length < 5)
            throw new Error("Theme name must contain at least 5 characters.");
          if (name === "ToolJet")
            throw new Error('The reserved theme name "ToolJet" cannot be used.');
          const existing = (await client.listAppThemes()).find((theme) => theme.name === name && !theme.isDisabled);
          if (existing) {
            const applied = await applyToApp(client, existing, args, existing.definition ?? args.definition);
            return ok({
              theme: existing,
              reused: true,
              ...applied ? { applied } : {},
              warnings: [
                `Theme "${name}" already exists in this workspace; returned it instead of creating a duplicate. ` + (applied ? "It is applied to the app." : "Apply it with update_app_settings, or use update_definition to change it.")
              ]
            });
          }
          try {
            const definition = requireValue(args.definition ?? definitionFromChoices(args), "primary (a hex colour; font and radius are optional)");
            const created = await client.createAppTheme({
              name,
              definition,
              isDefault: args.is_default ?? false
            });
            const applied = await applyToApp(client, created, args, definition);
            const accent = accentWarning(definition);
            return ok({ theme: created, ...applied ? { applied } : {}, ...accent ? { warnings: [accent] } : {} });
          } catch (error) {
            if (error instanceof ToolJetHttpError && error.status === 451) {
              return ok({
                theme: null,
                licensed: false,
                user_message: THEME_LICENCE_USER_MESSAGE,
                warnings: [
                  "Custom themes are not included in this ToolJet plan (HTTP 451). The app keeps the workspace default theme. Do not retry theme creation or guess a theme id; build the app on the default theme and repeat `user_message` to the user in the closing handoff."
                ]
              });
            }
            throw error;
          }
        }
        const themeId = requireValue(args.theme_id, "theme_id");
        await readTheme(client, themeId);
        if (args.action === "set_default") {
          await client.setDefaultAppTheme(themeId, args.is_default ?? true);
          return ok({ theme: await readTheme(client, themeId) });
        }
        if (args.action === "update_definition") {
          await client.updateAppThemeDefinition(themeId, requireValue(args.definition, "definition"));
          const accent = accentWarning(args.definition);
          return ok({ theme: await readTheme(client, themeId), ...accent ? { warnings: [accent] } : {} });
        }
        if (args.action === "rename") {
          await client.renameAppTheme(themeId, requireValue(args.name, "name"));
          return ok({ theme: await readTheme(client, themeId) });
        }
        if (args.confirm !== true) {
          throw new Error(`Deleting theme "${themeId}" requires confirm:true after exact-target user approval.`);
        }
        await client.deleteAppTheme(themeId);
        return ok({ deleted: true, theme_id: themeId });
      } catch (error) {
        return fail(error);
      }
    }
  };
}
var themes = [
  {
    action: "list",
    name: "list_workspace_themes",
    title: "List Workspace Theme Definitions",
    description: "Read workspace themes with id, name, and flags. Unlike list_app_themes, this also supports include_definitions:true for all definitions or theme_id for one full definition. Does not change themes.",
    required: [],
    optional: ["theme_id", "include_definitions"],
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  },
  {
    action: "create",
    name: "create_workspace_theme",
    title: "Create Workspace Theme",
    description: "Create a custom workspace theme, or reuse an existing active theme of the same name. Supply a name of at least five characters and either a full definition or primary (a hex accent), with optional font and radius, for a new theme. is_default can replace the workspace default. With both app_id and version_id, applies it to that app and selects dark mode for a dark light-mode canvas. License gates apply.",
    required: ["name"],
    optional: ["definition", "primary", "font", "radius", "is_default", "app_id", "version_id", "app_mode"],
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false }
  },
  {
    action: "set_default",
    name: "set_default_workspace_theme",
    title: "Set Default Workspace Theme",
    description: "Change whether an existing workspace theme is the default. is_default defaults to true; false removes its default status. Changes the workspace default used by apps.",
    required: ["theme_id"],
    optional: ["is_default"],
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false }
  },
  {
    action: "update_definition",
    name: "update_workspace_theme_definition",
    title: "Update Workspace Theme Definition",
    description: "Replace the full token definition of an existing workspace theme, affecting apps using it. Definitions require brand, text, border, systemStatus, and surface tokens with light/dark colors. License gates apply.",
    required: ["theme_id", "definition"],
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false }
  },
  {
    action: "rename",
    name: "rename_workspace_theme",
    title: "Rename Workspace Theme",
    description: "Replace the name of an existing workspace theme. Requires a theme_id from the active workspace; ToolJet permissions and license gates apply.",
    required: ["theme_id", "name"],
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false }
  },
  {
    action: "delete",
    name: "delete_workspace_theme",
    title: "Delete Workspace Theme",
    description: "Delete an existing workspace theme only after explicit approval of that exact theme. Requires confirm:true. ToolJet permissions and license gates apply.",
    required: ["theme_id", "confirm"],
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false }
  }
];
function themeActionTools(source) {
  return exposeActions(source, themes);
}
createRequire(import.meta.url);
var capabilityRequestSchema = external_exports.object({
  version_id: external_exports.string().uuid()
}).strict();
var datasourceCapabilitySchema = external_exports.enum(["query", "ai-model", "email"]);
var workflowCapabilityReportSchema = external_exports.object({
  version_id: external_exports.string().uuid(),
  authorable_node_types: external_exports.array(external_exports.string()),
  datasources: external_exports.array(external_exports.object({
    id: external_exports.string(),
    name: external_exports.string(),
    kind: external_exports.string(),
    capabilities: external_exports.array(datasourceCapabilitySchema)
  }).strict())
}).strict();
var AI_DATASOURCE_KINDS = /* @__PURE__ */ new Set(["openai", "anthropic", "gemini", "mistral_ai"]);
var EMAIL_DATASOURCE_KINDS = /* @__PURE__ */ new Set(["smtp", "sendgrid", "mailgun"]);
function datasourceCapabilities(kind) {
  const capabilities = ["query"];
  if (AI_DATASOURCE_KINDS.has(kind))
    capabilities.push("ai-model");
  if (EMAIL_DATASOURCE_KINDS.has(kind))
    capabilities.push("email");
  return capabilities;
}
async function getWorkflowCapabilities(client, input) {
  const { version_id } = capabilityRequestSchema.parse(input);
  const datasources = await client.workflows.listDatasources(version_id);
  return workflowCapabilityReportSchema.parse({
    version_id,
    authorable_node_types: nodeCatalog.nodes.map((node) => node.type),
    datasources: datasources.map((datasource) => ({
      id: datasource.id,
      name: datasource.name,
      kind: datasource.kind,
      capabilities: datasourceCapabilities(datasource.kind)
    }))
  });
}
function workflowReadiness(graph, structuralErrors) {
  if (structuralErrors.length)
    return { runtime_readiness: "blocked", blockers: structuralErrors };
  const adjacency = new Map(graph.nodes.map((node) => [node.id, []]));
  for (const edge of controlFlowEdges(graph))
    adjacency.get(edge.source)?.push(edge.target);
  const reachable = /* @__PURE__ */ new Set();
  const visit = (id) => {
    if (reachable.has(id))
      return;
    reachable.add(id);
    for (const target of adjacency.get(id) ?? [])
      visit(target);
  };
  for (const start of graph.nodes.filter((node) => node.type === "input" && node.data.nodeType === "start"))
    visit(start.id);
  const blockers = [];
  for (const node of graph.nodes.filter((node2) => reachable.has(node2.id))) {
    const issues = [];
    if (node.type === "query" && node.data.looped === true && (typeof node.data.iterationValuesCode !== "string" || !node.data.iterationValuesCode.trim()))
      issues.push("Loop requires an array expression.");
    if (node.type === "human")
      issues.push(...humanConfigurationErrors(node.data));
    if (node.type === "wait") {
      const duration = node.data.durationSeconds;
      if (typeof duration !== "number" || !Number.isFinite(duration) || duration < 1 || duration > 2592e3)
        issues.push("Wait duration must be between 1 second and 30 days.");
    }
    if (node.type === "filter" && [node.data.inputExpression, node.data.predicateExpression].some((value) => typeof value !== "string" || !value.trim()))
      issues.push("Filter requires input and predicate expressions.");
    if (node.type === "if-condition") {
      const conditions = Array.isArray(node.data.conditions) ? node.data.conditions : [{ code: node.data.code }];
      if (!conditions.length || conditions.some((branch) => !branch || typeof branch.code !== "string" || !branch.code.trim()))
        issues.push("Every condition branch requires an expression.");
    }
    for (const message of issues)
      blockers.push({ code: "node_configuration", path: `nodes.${node.id}`, message });
  }
  for (const filter of graph.nodes.filter((node) => node.type === "filter")) {
    if (!controlFlowEdges(graph).some((edge) => edge.target === filter.id))
      blockers.push({
        code: "filter_missing_input",
        path: `nodes.${filter.id}`,
        message: "Filter requires one upstream connection before it can run."
      });
  }
  for (const agent of graph.nodes.filter((node) => node.type === "agent" && reachable.has(node.id))) {
    const attachment = graph.edges.find((edge) => edge.target === agent.id && edge.targetHandle === "ai-model");
    const child = attachment && graph.nodes.find((node) => node.id === attachment.source);
    const definitionId = child?.data.idOnDefinition;
    const mapping = typeof definitionId === "string" && graph.queries.find((query) => query.idOnDefinition === definitionId);
    if (!attachment || !child || !mapping)
      blockers.push({
        code: "agent_missing_model",
        path: `nodes.${agent.id}.model`,
        message: "Reachable Agent requires one configured AI model attachment."
      });
  }
  return { runtime_readiness: blockers.length ? "draft_only" : "runnable", blockers };
}
var plans = /* @__PURE__ */ new Map();
var TTL = 30 * 6e4;
function prune() {
  for (const [key, plan] of plans)
    if (plan.expires <= Date.now())
      plans.delete(key);
}
async function prepare(client, workflowId, versionId, spec, ids) {
  const snapshot = await client.get(workflowId, versionId);
  if (!snapshot.editable)
    throw new Error("Only editable draft workflow versions can be changed.");
  const [queries, datasources] = await Promise.all([client.getQueries(versionId), client.listDatasources(versionId)]);
  const compiled = compileGraph(snapshot.definition, spec, ids, new Map(datasources.map((datasource) => [datasource.id, datasource.kind])));
  const warnings = [];
  const writes = [];
  const finalDefinitionIds = new Set(compiled.graph.nodes.map((node) => node.data.idOnDefinition).filter((value) => typeof value === "string"));
  const removedDefinitionIds = new Set(snapshot.definition.nodes.map((node) => node.data.idOnDefinition).filter((value) => typeof value === "string" && !finalDefinitionIds.has(value)));
  const deletions = [];
  for (const mapping of snapshot.definition.queries) {
    if (!removedDefinitionIds.has(mapping.idOnDefinition))
      continue;
    if (compiled.graph.queries.some((retained) => retained.id === mapping.id))
      continue;
    if (deletions.some((deletion) => deletion.query_id === mapping.id))
      continue;
    const node = snapshot.definition.nodes.find((candidate) => candidate.data.idOnDefinition === mapping.idOnDefinition);
    if (!node)
      continue;
    if (!queries.some((query) => query.id === mapping.id))
      throw new Error(`Query ${mapping.id} is missing from the target version.`);
    deletions.push({ node_id: node.id, definition_id: mapping.idOnDefinition, query_id: mapping.id });
  }
  const claimedNames = /* @__PURE__ */ new Set();
  for (const item of compiled.query_nodes) {
    const existingMapping = snapshot.definition.queries.find((q) => q.idOnDefinition === item.definition_id);
    const oldQuery = queries.find((q) => q.id === existingMapping?.id);
    if (existingMapping && !oldQuery)
      throw new Error(`Query ${existingMapping.id} is missing from the target version.`);
    if (oldQuery && snapshot.definition.nodes.filter((n) => snapshot.definition.queries.some((q) => q.id === oldQuery.id && q.idOnDefinition === n.data.idOnDefinition)).length > 1)
      throw new Error(`Query ${oldQuery.id} is shared by multiple nodes. Shared query editing is unsupported.`);
    const input = item.role === "workflow-node" ? item.spec : void 0;
    const datasource = item.role === "agent-model" ? datasources.find((d) => d.id === item.datasource_id) : input.type === "javascript" || input.type === "loop" ? datasources.find((d) => d.kind === "runjs") : datasources.find((d) => d.id === input.datasource_id);
    const label = item.role === "agent-model" ? "Agent model" : `node ${input.ref}`;
    if (!datasource)
      throw new Error(`Datasource unavailable for ${label}.`);
    if (item.role === "agent-model" && !AI_DATASOURCE_KINDS.has(datasource.kind))
      throw new Error(`Datasource ${datasource.id} is not an AI model datasource.`);
    const kind = datasource.kind;
    const dataSourceId = datasource.id;
    const name = item.role === "agent-model" ? item.name : input.name;
    if (oldQuery && (oldQuery.kind !== kind || oldQuery.data_source_id !== dataSourceId))
      throw new Error(item.role === "agent-model" ? "Changing an Agent model datasource is unsupported; remove the model first, then add its replacement in a second phase." : "Changing an existing query datasource is unsupported; add a new node.");
    if (oldQuery?.name !== void 0 && oldQuery.name !== name)
      throw new Error(item.role === "agent-model" ? "Renaming an Agent model query is unsupported; remove the model first, then add its replacement in a second phase." : "Renaming existing queries is unsupported because code references cannot be rewritten safely.");
    if (claimedNames.has(name) || queries.some((q) => q.name === name && q.id !== oldQuery?.id))
      throw new Error(`Duplicate query name: ${name}`);
    claimedNames.add(name);
    const requestedOptions = item.role === "agent-model" ? item.options : input.type === "javascript" || input.type === "loop" ? { ...oldQuery?.options ?? {}, code: input.code } : input.options;
    let options = item.role === "agent-model" ? structuredClone(requestedOptions) : normalizeQueryOptions(kind, requestedOptions);
    if (kind === "workflows")
      options = (await client.resolveReference(options, snapshot)).options;
    if (item.role === "workflow-node" && kind === "runjs")
      assertWorkflowJavaScript(options.code, label);
    if (item.role === "workflow-node" && kind === "tooljetdb") {
      const { notes } = normalizeToolJetDbSqlMode(normalizeQueryToggles(requestedOptions));
      if (notes.length)
        warnings.push(`${label}: ToolJet DB query: ${notes.join("; ")}.`);
    }
    if (item.role === "workflow-node") {
      const validation2 = validateQueryOptions(kind, options, "workflow");
      if (validation2.errors.length)
        throw new Error(issueMessages(validation2.errors).join(" "));
      warnings.push(...issueMessages(validation2.warnings));
    }
    writes.push({ node_id: item.node_id, definition_id: item.definition_id, existing_id: oldQuery?.id, name, dataSourceId: dataSourceId ?? "", kind, options });
    if (!existingMapping && !compiled.graph.queries.some((mapping) => mapping.idOnDefinition === item.definition_id))
      compiled.graph.queries.push({ idOnDefinition: item.definition_id, id: `pending:${item.node_id}` });
  }
  const stateNames = /* @__PURE__ */ new Set();
  for (const node of compiled.graph.nodes) {
    const mapping = compiled.graph.queries.find((mapping2) => mapping2.idOnDefinition === node.data.idOnDefinition);
    const write = writes.find((write2) => write2.node_id === node.id);
    const name = node.type === "query" ? write?.name ?? queries.find((query) => query.id === mapping?.id)?.name : node.data.nodeName;
    if (typeof name !== "string" || !name.trim())
      continue;
    if (stateNames.has(name))
      throw new Error(`Duplicate workflow node name: ${name}`);
    stateNames.add(name);
  }
  const queryIds = /* @__PURE__ */ new Set([...queries.map((q) => q.id), ...writes.filter((q) => !q.existing_id).map((q) => `pending:${q.node_id}`)]);
  const validation = validateGraph(compiled.graph, queryIds);
  const readiness = workflowReadiness(compiled.graph, validation.errors);
  return { snapshot, compiled, writes, deletions, validation, readiness, warnings };
}
async function lint(client, workflowId, versionId, spec, allowDraft = false) {
  const prepared = await prepare(client, workflowId, versionId, spec);
  if (prepared.validation.errors.length || prepared.readiness.runtime_readiness === "draft_only" && !allowDraft)
    return { ...prepared.validation, ...prepared.readiness, query_warnings: prepared.warnings };
  prune();
  while (plans.size >= 200)
    plans.delete(plans.keys().next().value);
  const token = randomUUID();
  plans.set(token, { scope: await client.planScope(), workflowId, versionId, spec: structuredClone(spec), ids: prepared.compiled, allowDraft, expires: Date.now() + TTL });
  return {
    plan_token: token,
    expires_in_seconds: TTL / 1e3,
    node_ids: prepared.compiled.node_ids,
    edge_ids: prepared.compiled.edge_ids,
    ...prepared.validation,
    ...prepared.readiness,
    query_warnings: prepared.warnings,
    changes: { node_upserts: spec.nodes.length, edge_upserts: spec.edges.length, node_removals: spec.remove_node_ids, edge_removals: spec.remove_edge_ids, queries: [...prepared.writes.map((q) => ({ name: q.name, operation: q.existing_id ? "update" : "create" })), ...prepared.deletions.map((q) => ({ query_id: q.query_id, operation: "delete" }))] }
  };
}
async function apply(client, token) {
  prune();
  const scope2 = await client.planScope();
  const plan = plans.get(token);
  if (!plan || plan.scope !== scope2)
    throw new Error("Unknown, expired, consumed, or differently scoped plan. Run lint_workflow_spec again.");
  plans.delete(token);
  const { compiled, snapshot, writes, deletions, validation, readiness } = await prepare(client, plan.workflowId, plan.versionId, plan.spec, plan.ids);
  if (validation.errors.length)
    throw new Error(JSON.stringify(validation.errors));
  if (readiness.runtime_readiness === "draft_only" && !plan.allowDraft)
    throw new Error(JSON.stringify(readiness.blockers));
  const completed = [];
  let phase = "queries";
  let attemptedQuery;
  try {
    for (const write of writes) {
      attemptedQuery = { name: write.name, node_id: write.node_id, existing_id: write.existing_id };
      const result = write.existing_id ? await client.updateQuery({ queryId: write.existing_id, versionId: plan.versionId, name: write.name, options: write.options }) : await client.createWorkflowQuery({ workflowId: plan.workflowId, versionId: plan.versionId, name: write.name, dataSourceId: write.dataSourceId || void 0, kind: write.kind, options: write.options });
      completed.push({ operation: write.existing_id ? "update" : "create", query_id: result.query_id, node_id: write.node_id });
      compiled.graph.queries = compiled.graph.queries.filter((q) => q.idOnDefinition !== write.definition_id);
      compiled.graph.queries.push({ idOnDefinition: write.definition_id, id: result.query_id });
      attemptedQuery = void 0;
    }
    phase = "save";
    await client.save(snapshot, compiled.graph);
    phase = "readback";
    const [saved, queries] = await Promise.all([client.get(plan.workflowId, plan.versionId), client.getQueries(plan.versionId)]);
    const validation2 = validateGraph(saved.definition, new Set(queries.map((q) => q.id)));
    if (!isDeepStrictEqual(saved.definition, compiled.graph))
      throw new Error("Saved definition differs from the intended graph. Inspect get_workflow before retrying.");
    for (const write of writes) {
      const id = completed.find((q) => q.node_id === write.node_id).query_id;
      const persisted = queries.find((q) => q.id === id);
      if (!persisted || persisted.name !== write.name || persisted.kind !== write.kind || persisted.data_source_id !== write.dataSourceId || !isDeepStrictEqual(persisted.options, write.options))
        throw new Error(`Query ${id} readback differs from intended datasource, kind, name, or options.`);
    }
    if (validation2.errors.length)
      throw new Error(JSON.stringify(validation2.errors));
    phase = "query_deletions";
    for (const deletion of deletions) {
      attemptedQuery = { name: deletion.query_id, node_id: deletion.node_id, existing_id: deletion.query_id };
      await client.deleteQuery({ queryId: deletion.query_id, versionId: plan.versionId });
      completed.push({ operation: "delete", query_id: deletion.query_id, node_id: deletion.node_id });
      attemptedQuery = void 0;
    }
    return { workflow_id: plan.workflowId, version_id: plan.versionId, editor_url: saved.editor_url, node_ids: compiled.node_ids, edge_ids: compiled.edge_ids, completed, validation: validation2, ...readiness };
  } catch (error) {
    return {
      failed: true,
      workflow_id: plan.workflowId,
      version_id: plan.versionId,
      phase,
      completed,
      attempted_query: attemptedQuery,
      node_ids: compiled.node_ids,
      edge_ids: compiled.edge_ids,
      graph_persistence: phase === "queries" ? "not_attempted" : phase === "save" ? "unknown" : "saved",
      error: error instanceof Error ? error.message : String(error),
      recovery: "Inspect get_workflow and its queries; reuse persisted IDs when replanning. Do not repeat creation blindly. No resources were automatically deleted."
    };
  }
}
async function deleteNode(client, workflowId, versionId, nodeId) {
  const snapshot = await client.get(workflowId, versionId);
  if (!snapshot.definition.nodes.some((node) => node.id === nodeId))
    throw new Error(`Unknown workflow node: ${nodeId}`);
  const spec = specSchema.parse({ remove_node_ids: [nodeId], remove_edge_ids: snapshot.definition.edges.filter((edge) => edge.source === nodeId || edge.target === nodeId).map((edge) => edge.id) });
  const result = await lint(client, workflowId, versionId, spec, true);
  if (!("plan_token" in result))
    throw new Error(JSON.stringify({ errors: result.errors, blockers: result.blockers }));
  return apply(client, result.plan_token);
}
export {
  codeAppReadFilesTool as a,
  codeAppWriteFilesTool as b,
  codeAppScaffoldTool as c,
  codeAppBuildTool as d,
  codeAppInstallTool as e,
  codeAppAddDependencyTool as f,
  createAppTool as g,
  capabilityRequestSchema as h,
  getWorkflowCapabilities as i,
  apply as j,
  deleteNode as k,
  lint as l,
  manageThemeTool as m,
  noCodeIdentity as n,
  markHostedServer as o,
  runAppTestsTool as r,
  themeActionTools as t
};
