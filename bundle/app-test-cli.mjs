#!/usr/bin/env node

// dist/appTestCli.js
import { realpathSync } from "node:fs";
import { resolve as resolve2 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";

// dist/appTestRunner.js
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
var RUNTIME_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "app-test-runtime");
var TEST_FILE = /\.test\.(tsx?|jsx?)$/;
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
function findTestFiles(projectDir) {
  const src = join(projectDir, "frontend", "src");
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
async function bundle(esbuild, projectDir, testFile) {
  const frontend = join(projectDir, "frontend");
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
      tsconfig: existsSync(join(frontend, "tsconfig.json")) ? join(frontend, "tsconfig.json") : void 0,
      nodePaths: [join(frontend, "node_modules")],
      define: { "process.env.NODE_ENV": '"development"' },
      banner: { js: 'globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.process = globalThis.process || { env: { NODE_ENV: "development" } };' },
      loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl", ".jpg": "dataurl", ".jpeg": "dataurl", ".gif": "dataurl", ".webp": "dataurl", ".woff": "empty", ".woff2": "empty" },
      plugins: [plugin]
    });
    return { code: result.outputFiles[0].text };
  } catch (err) {
    const messages = (err?.errors ?? []).map((e) => `${e.location ? `${e.location.file}:${e.location.line}: ` : ""}${e.text}`);
    return { error: messages.length ? messages.slice(0, 5).join("\n") : String(err?.message ?? err) };
  }
}
async function runAppTests(projectDir, options = {}) {
  const started = Date.now();
  const done = (run) => ({ ...run, durationMs: Date.now() - started });
  const files = findTestFiles(projectDir);
  if (!files.length)
    return done({ status: "no_tests", tests: [], blockedRequests: [] });
  if (!existsSync(join(projectDir, "frontend", "node_modules", "react"))) {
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
      const rel = relative(projectDir, file).split(sep).join("/");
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
  if (unsandboxed || process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED === "1")
    return { command: process.execPath, args: node };
  return { unavailable: "No test sandbox is configured on the MCP host (set MCP_APP_TEST_NSJAIL); the tests cannot run" };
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
      let out = "";
      let err = "";
      let outOfMemory = false;
      let killed = false;
      child.stdout.setEncoding("utf8").on("data", (chunk) => out += chunk);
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
        const line = out.trim().split("\n").pop() ?? "";
        try {
          return resolveRun(JSON.parse(line));
        } catch {
          if (/Couldn't launch the child process|clone\(flags=.*failed/.test(err)) {
            return resolveRun({ ...crashed(""), unavailable: "The test sandbox (nsjail) could not start on the MCP host: like RunPy, it needs the container to run with an unconfined seccomp profile" });
          }
          if (killed || Date.now() - startedAt >= fileTimeoutMs - 1e3)
            return resolveRun({ ...crashed(""), timedOut: true });
          if (outOfMemory)
            return resolveRun({ ...crashed(""), outOfMemory: true });
          const detail = err.split("\n").filter((l) => l.trim() && !/^\[[A-Z]\]\[/.test(l)).slice(0, 3).join(" ");
          return resolveRun(crashed(detail || `the test worker exited (${code2 ?? signal})`));
        }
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
    return { projectDir: resolve2(projectDir) };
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
  return { projectDir: resolve2(projectDir), filter };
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
    return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath2(import.meta.url));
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
