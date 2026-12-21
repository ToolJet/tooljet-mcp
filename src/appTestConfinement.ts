import { readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';

/*
  What bundling a test file may read: the project (its own node_modules included) and the test runtime's files and
  packages. esbuild runs on the host before the sandbox starts, so every file it loads is checked after following
  symlinks, and tsconfig.json is read here, never by esbuild: a config outside the project is not read, and esbuild is
  given only the options it needs (tsconfigRaw), so it looks for no tsconfig.json of its own.
  Mirrors the server-mode rule of the CLI's library build (cli/src/lib/library/confinement.ts).
*/
export interface Confinement {
  projectRoot: string;
  /** Real paths a file the bundle reads may sit in. */
  roots: string[];
}

const realpath = (file: string): string => {
  try {
    return realpathSync.native(file);
  } catch {
    const parent = dirname(file);
    return parent === file ? file : join(realpath(parent), basename(file));
  }
};

const isInside = (file: string, root: string): boolean => {
  const rel = relative(root, file);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};

export function testConfinement(projectRoot: string, runtimeDirs: string[]): Confinement {
  const absolute = resolve(projectRoot);
  return { projectRoot: absolute, roots: [...new Set([absolute, ...runtimeDirs].map((dir) => realpath(resolve(dir))))] };
}

/** Why `file` may not be read, or undefined when it may. The reason never names the file: it may sit outside the project. */
export function confinementDenial(confinement: Confinement, file: string): string | undefined {
  const real = realpath(resolve(confinement.projectRoot, file));
  if (confinement.roots.some((root) => isInside(real, root))) return undefined;
  return 'a file outside the project; a test reads only the project and its installed packages.';
}

/** esbuild plugin, registered first: refuses to load any file outside the confinement, however it was resolved. */
export const confinementPlugin = (confinement: Confinement) => ({
  name: 'tooljet-app-test-confinement',
  setup(build: any) {
    build.onLoad({ filter: /.*/ }, (args: { path: string; namespace: string }) => {
      if (args.namespace !== 'file') return undefined;
      const denial = confinementDenial(confinement, args.path);
      return denial ? { errors: [{ text: `Refused to load ${denial}` }] } : undefined;
    });
  },
});

/** JSON with comments and trailing commas, as tsconfig.json allows. */
export function parseJsonc(text: string): unknown {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      const start = i;
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++;
      out += text.slice(start, i + 1);
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 1;
    } else out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

const isFile = (file: string): boolean => {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
};

/** The file an `extends` entry names, inside the project only (a relative path, or a package in node_modules). */
function extendsTarget(confinement: Confinement, spec: string, fromDir: string): string | undefined {
  const isPath = isAbsolute(spec) || /^\.\.?([\\/]|$)/.test(spec);
  if (!isPath && spec.split(/[\\/]/).some((segment) => segment === '.' || segment === '..')) {
    throw new Error(`Refused tsconfig.json: it extends "${spec}", a package path that leaves node_modules.`);
  }
  const candidates = (file: string) => (file.endsWith('.json') ? [file] : [file, `${file}.json`, join(file, 'tsconfig.json')]);
  const bases: string[] = [];
  if (isPath) bases.push(resolve(fromDir, spec));
  else for (let dir = fromDir; isInside(dir, confinement.projectRoot); dir = dirname(dir)) bases.push(join(dir, 'node_modules', spec));
  for (const base of bases) {
    for (const file of candidates(base)) {
      if (confinementDenial(confinement, file)) throw new Error(`Refused tsconfig.json: it extends ${confinementDenial(confinement, file)}`);
      if (isFile(file)) return file;
    }
  }
  return undefined;
}

interface CompilerOptions {
  baseUrl?: string;
  paths?: Record<string, string[]>;
  [option: string]: unknown;
}

/** Options from a tsconfig file and the configs it extends (nearest wins), with baseUrl made absolute. */
function readCompilerOptions(confinement: Confinement, file: string, seen: Set<string>): CompilerOptions {
  if (seen.has(file) || seen.size > 16) return {};
  seen.add(file);
  const denial = confinementDenial(confinement, file);
  if (denial) throw new Error(`Refused tsconfig.json: it is ${denial}`);
  let config: { extends?: unknown; compilerOptions?: CompilerOptions };
  try {
    config = (parseJsonc(readFileSync(file, 'utf8')) ?? {}) as typeof config;
  } catch {
    throw new Error(`${relative(confinement.projectRoot, file)} is not valid JSON.`);
  }
  const specs = (Array.isArray(config.extends) ? config.extends : [config.extends]).filter((s): s is string => typeof s === 'string');
  let options: CompilerOptions = {};
  for (const spec of specs) {
    const target = extendsTarget(confinement, spec, dirname(file));
    if (target) options = { ...options, ...readCompilerOptions(confinement, target, seen) };
  }
  const own = { ...(config.compilerOptions ?? {}) };
  if (typeof own.baseUrl === 'string') own.baseUrl = resolve(dirname(file), own.baseUrl);
  if (own.paths && typeof own.baseUrl !== 'string' && typeof options.baseUrl !== 'string') own.baseUrl = dirname(file);
  return { ...options, ...own };
}

const PASSED_OPTIONS = ['jsx', 'jsxFactory', 'jsxFragmentFactory', 'jsxImportSource', 'experimentalDecorators', 'useDefineForClassFields', 'verbatimModuleSyntax', 'preserveValueImports', 'importsNotUsedAsValues', 'alwaysStrict'];

/**
 * The tsconfigRaw esbuild gets for a project: what esbuild uses from frontend/tsconfig.json and the configs it
 * extends, read here with every file and every baseUrl and paths target checked to be inside the project.
 */
export function confinedTsconfigRaw(confinement: Confinement, tsconfigPath: string): { compilerOptions: Record<string, unknown> } {
  if (!isFile(tsconfigPath)) return { compilerOptions: {} };
  const options = readCompilerOptions(confinement, tsconfigPath, new Set());
  const compilerOptions: Record<string, unknown> = {};
  for (const name of PASSED_OPTIONS) if (options[name] !== undefined) compilerOptions[name] = options[name];
  if (typeof options.baseUrl === 'string') {
    const denial = confinementDenial(confinement, options.baseUrl);
    if (denial) throw new Error(`Refused tsconfig.json: its baseUrl is ${denial}`);
    compilerOptions.baseUrl = options.baseUrl;
  }
  if (options.paths && typeof options.paths === 'object') {
    const base = (compilerOptions.baseUrl as string | undefined) ?? dirname(tsconfigPath);
    for (const targets of Object.values(options.paths)) {
      for (const target of Array.isArray(targets) ? targets : []) {
        const denial = typeof target === 'string' ? confinementDenial(confinement, resolve(base, target.replace(/\*/g, '_'))) : 'not a path';
        if (denial) throw new Error(`Refused tsconfig.json: a paths target is ${denial}`);
      }
    }
    compilerOptions.paths = options.paths;
    compilerOptions.baseUrl = base;
  }
  return { compilerOptions };
}
