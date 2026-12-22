#!/usr/bin/env node

// dist/appTestCli.js
import { realpathSync as realpathSync2 } from "node:fs";
import { resolve as resolve3 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";

// dist/appTestRunner.js
import { existsSync, readdirSync, readFileSync as readFileSync2 } from "node:fs";
import { dirname as dirname2, join as join2, relative as relative2, resolve as resolve2, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";

// dist/appTestConfinement.js
import { readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
var realpath = (file) => {
  try {
    return realpathSync.native(file);
  } catch {
    const parent = dirname(file);
    return parent === file ? file : join(realpath(parent), basename(file));
  }
};
var isInside = (file, root) => {
  const rel = relative(root, file);
  return rel === "" || !rel.startsWith("..") && !isAbsolute(rel);
};
function testConfinement(projectRoot, runtimeDirs) {
  const absolute = resolve(projectRoot);
  return { projectRoot: absolute, roots: [...new Set([absolute, ...runtimeDirs].map((dir) => realpath(resolve(dir))))] };
}
function confinementDenial(confinement, file) {
  const real = realpath(resolve(confinement.projectRoot, file));
  if (confinement.roots.some((root) => isInside(real, root)))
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

// dist/appTestResult.js
var MAX_RESULTS_PER_FILE = 1e3;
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
function readFileRun(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return void 0;
  const run = value;
  if (!Array.isArray(run.results) || run.results.length > MAX_RESULTS_PER_FILE)
    return void 0;
  const results = [];
  for (const item of run.results) {
    const result = readResult(item);
    if (!result)
      return void 0;
    results.push(result);
  }
  const blockedRequests = (Array.isArray(run.blockedRequests) ? run.blockedRequests : []).slice(0, 200).map((url) => text(url, 500)).filter((url) => url !== void 0);
  const loadError = text(run.loadError, 4e3);
  return { results, blockedRequests, ...loadError !== void 0 ? { loadError } : {} };
}

// dist/appTestRunner.js
var RUNTIME_DIR = resolve2(dirname2(fileURLToPath(import.meta.url)), "..", "app-test-runtime");
var TEST_FILE = /\.test\.(tsx?|jsx?)$/;
var DEFAULT_TIMEOUT_MS = Number(process.env.MCP_APP_TEST_TIMEOUT_MS ?? 5 * 6e4);
var optional = async (specifier) => {
  try {
    return await import(specifier);
  } catch {
    try {
      const path = createRequire(join2(RUNTIME_DIR, "index.js")).resolve(specifier);
      return await import(pathToFileURL(path).href);
    } catch {
      return null;
    }
  }
};
function findTestFiles(projectDir) {
  const src = join2(projectDir, "frontend", "src");
  if (!existsSync(src))
    return [];
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith("."))
        continue;
      const full = join2(dir, entry.name);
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
async function bundle(esbuild, projectDir, testFile) {
  const frontend = join2(projectDir, "frontend");
  const packages = jsdomPackagesDir();
  const confinement = testConfinement(projectDir, [RUNTIME_DIR, join2(frontend, "node_modules"), ...packages ? [packages] : []]);
  let tsconfigRaw;
  try {
    tsconfigRaw = confinedTsconfigRaw(confinement, join2(frontend, "tsconfig.json"));
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
  const plugin = {
    name: "tooljet-app-test",
    setup(build) {
      build.onResolve({ filter: /^@tooljet\/custom-component-sdk$/ }, () => ({ path: join2(RUNTIME_DIR, "sdk-mock.js") }));
      build.onResolve({ filter: /^@tooljet\/app-test$/ }, () => ({ path: join2(RUNTIME_DIR, "app-test.js") }));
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
      nodePaths: [join2(frontend, "node_modules")],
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
function hostTestRefusal() {
  if (process.env.MCP_APP_TEST_REQUIRE_SERVICE === "1" || hostedServer && process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED !== "1") {
    return "Tests run only in the build service sandbox here, and it is not configured (MCP_CODE_BUILD_WORKER_URL); nothing ran on this server.";
  }
  return void 0;
}
async function runAppTests(projectDir, options = {}) {
  const started = Date.now();
  const done = (run) => ({ ...run, ...boundTestResults(run.tests), durationMs: Date.now() - started });
  const refusal = options.unsandboxed ? void 0 : hostTestRefusal();
  if (refusal)
    return done({ status: "runner_unavailable", tests: [], blockedRequests: [], error: refusal });
  const files = findTestFiles(projectDir);
  if (!files.length)
    return done({ status: "no_tests", tests: [], blockedRequests: [] });
  if (!existsSync(join2(projectDir, "frontend", "node_modules", "react"))) {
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
      const rel = relative2(projectDir, file).split(sep).join("/");
      const picked = options.filter?.length ? options.filter.filter((s) => s.file === rel) : void 0;
      if (picked && !picked.length)
        continue;
      const names = picked?.some((s) => !s.name) ? void 0 : picked?.map((s) => s.name);
      const bundled = await bundle(esbuild, projectDir, file);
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
  const worker = join2(RUNTIME_DIR, "jsdom-worker.mjs");
  const packages = jsdomPackagesDir();
  if (!packages)
    return { unavailable: "jsdom is not installed on the MCP host; the tests cannot run" };
  const node = [
    `--max-old-space-size=${WORKER_HEAP_MB}`,
    "--permission",
    `--allow-fs-read=${worker}`,
    `--allow-fs-read=${join2(packages, "*")}`,
    worker,
    ...names?.length ? [JSON.stringify(names)] : []
  ];
  const nsjail = process.env.MCP_APP_TEST_NSJAIL;
  if (nsjail) {
    const seconds = String(Math.ceil(fileTimeoutMs / 1e3));
    const mounts = [.../* @__PURE__ */ new Set([RUNTIME_DIR, packages])].flatMap((dir) => ["--bindmount_ro", `${dir}:${dir}`]);
    return { command: nsjail, args: ["--config", join2(RUNTIME_DIR, "nsjail.cfg"), ...mounts, "--time_limit", seconds, "--", process.execPath, ...node] };
  }
  if (unsandboxed || process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED === "1" && !hostTestRefusal())
    return { command: process.execPath, args: node };
  return { unavailable: "The test sandbox (nsjail) is not installed on this server, so the tests cannot run. An admin must install nsjail and set MCP_APP_TEST_NSJAIL." };
}
function jsdomPackagesDir() {
  try {
    const entry = createRequire(join2(RUNTIME_DIR, "index.js")).resolve("jsdom");
    const at = entry.lastIndexOf(`${sep}node_modules${sep}`);
    return at === -1 ? void 0 : entry.slice(0, at + `${sep}node_modules`.length);
  } catch {
    return void 0;
  }
}
function jsdomEngine(fileTimeoutMs, unsandboxed) {
  if (!existsSync(join2(RUNTIME_DIR, "jsdom-worker.mjs")))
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

// dist/appTestCli.js
function parseArgs(argv) {
  const [projectDir, ...rest] = argv;
  if (!projectDir || projectDir.startsWith("--"))
    return { error: "usage: app-test-cli <projectDir> [--filter <json>]" };
  if (!rest.length)
    return { projectDir: resolve3(projectDir) };
  if (rest[0] !== "--filter" || rest.length !== 2)
    return { error: `unexpected arguments: ${rest.join(" ")}` };
  let filter;
  try {
    filter = JSON.parse(rest[1]);
  } catch {
    return { error: "--filter is not JSON" };
  }
  const valid = Array.isArray(filter) && filter.every((s) => s && typeof s === "object" && typeof s.file === "string" && (s.name === void 0 || typeof s.name === "string"));
  if (!valid)
    return { error: "--filter must be an array of { file, name? }" };
  return { projectDir: resolve3(projectDir), filter };
}
async function main(argv) {
  const args = parseArgs(argv);
  if ("error" in args) {
    process.stderr.write(`${args.error}
`);
    return 2;
  }
  const timeoutMs = Number(process.env.MCP_APP_TEST_TIMEOUT_MS ?? 4 * 6e4);
  const run = await runAppTests(args.projectDir, { filter: args.filter, timeoutMs, unsandboxed: true });
  process.stdout.write(`${JSON.stringify(run)}
`);
  return 0;
}
var invokedDirectly = () => {
  try {
    return !!process.argv[1] && realpathSync2(process.argv[1]) === realpathSync2(fileURLToPath2(import.meta.url));
  } catch {
    return false;
  }
};
if (invokedDirectly())
  process.exitCode = await main(process.argv.slice(2));
export {
  main,
  parseArgs
};
