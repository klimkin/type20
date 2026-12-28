#!/usr/bin/env bun
import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { lstatSync, realpathSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { companion, compile, type Input } from "./herolab";

function outputPath(path: string, suffix: "user" | "aug") {
  const ext = extname(path);
  const stem = basename(path, ext).replace(/^(?:Type20-)+/i, "");
  if (!stem.trim() || ext.toLowerCase() !== "." + suffix)
    throw Error(`Expected a .${suffix} output filename, received ${path}`);
  return join(dirname(path), `Type20-${stem}${ext}`);
}

type Artifact = { path: string; previousName: string; content: string };

// Check the actual entry points, including files outside the project's
// include list. No module in a batch should run before the last one passes.
async function checkSources(sources: readonly string[]) {
  if (!sources.length) return;
  const files = sources.map(source => realpathSync(resolve(source)));
  const options = ["--strict", "--noUncheckedIndexedAccess", "--exactOptionalPropertyTypes",
    "--checkJs", "--noEmit", "--allowImportingTsExtensions"];
  const result = await Bun.$`${process.execPath} check --no-script ${options} ${files}`.quiet().nothrow();
  if (result.exitCode) throw Error("Type check failed\n" + result.stderr.toString() + result.stdout.toString());
}

// A batch shares one directory, including any companion .aug files.
// Finish compilation and stage every file before replacing any output.
async function publish(files: Artifact[]) {
  if (!files.length) return;
  const dir = dirname(resolve(files[0]!.path));
  for (const { path } of files) {
    const existing = lstatSync(path, { throwIfNoEntry: false });
    if (existing && !existing.isFile()) throw Error("Expected an output file: " + path);
  }
  await mkdir(dir, { recursive: true });
  const stage = await mkdtemp(join(dir, ".type20-"));
  const staged = (path: string) => join(stage, basename(path));
  try {
    for (const { path, content } of files) await Bun.write(staged(path), content);
    for (const { path } of files) await rename(staged(path), path);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

export async function prepareArtifacts(input: string | readonly string[] = "build", output?: string) {
  if (output !== undefined && (input === "build" || typeof input !== "string"))
    throw Error("An output path requires a single source file");
  const sources = input === "build"
    ? [...new Bun.Glob("rules/*.ts").scanSync()].filter(file => !file.endsWith(".d.ts"))
    : typeof input === "string" ? [input] : input;
  await checkSources(sources);
  const outputs = new Map<string, Artifact>();
  for (const source of sources) {
    const { default: rule, outputName, originalName }: { default: Input; outputName?: string; originalName?: string } =
      await import(pathToFileURL(resolve(source)).href);
    if (outputName !== undefined && !/^[A-Za-z0-9_-]+$/.test(outputName)) throw Error("Invalid output name");
    if (originalName !== undefined && !/^[A-Za-z0-9_-]+(?: [A-Za-z0-9_-]+)*$/.test(originalName)) {
      throw Error("Invalid original name");
    }
    const xml = compile(rule);
    const primary = Array.isArray(rule) ? rule[0]! : rule;
    const name = primary.source.name.replace(/[^A-Za-z0-9_-]+/g, "-");
    const suffix = primary.kind === "structure" ? "aug" : "user";
    const file = outputPath(output ?? join("output", `${outputName ?? name + "-DSL"}.${suffix}`), suffix);
    const structure = companion(rule);
    const files = [{ path: file, content: xml }];
    if (structure) files.push({ path: file.replace(/\.user$/i, ".aug"), content: compile(structure) });
    for (const { path, content } of files) {
      if (outputs.has(path.toLowerCase())) throw new Error(`Duplicate output: ${path}`);
      const previousName = originalName ? originalName + extname(path).toLowerCase() : basename(path).slice("Type20-".length);
      outputs.set(path.toLowerCase(), { path, previousName, content });
    }
    const prefix = xml.match(/debug "(T20 [a-f0-9]{8} \w+) /)?.[1];
    if (prefix) console.log(`Hero Lab Debug Output prefix: ${prefix}`);
  }
  return [...outputs.values()];
}

export async function buildArtifacts(input: string | readonly string[] = "build", output?: string) {
  const files = await prepareArtifacts(input, output);
  await publish(files);
  return files;
}

export async function build(input?: string, output?: string) {
  return (await buildArtifacts(input, output)).map(file => file.path);
}

async function explainFile(source: string) {
  await checkSources([source]);
  const { explain } = await import("./explain");
  const { default: rule } = await import(pathToFileURL(resolve(source)).href);
  return explain(rule);
}

const usage = `Usage: type20 [build]
       type20 <source.ts> [output]
       type20 explain <source.ts>`;

if (import.meta.main) {
  const args = Bun.argv.slice(2);
  const [command = "build", argument] = args;
  if ((command === "--help" || command === "-h") && args.length === 1) {
    console.log(usage);
  } else if (command === "explain" && args.length === 2 && argument) {
    console.log(await explainFile(argument));
  } else if ((command === "build" && args.length <= 1) ||
      (/\.[cm]?[jt]sx?$/i.test(command) && args.length <= 2 && argument !== "")) {
    for (const path of await build(command, argument)) console.log(path);
  } else {
    console.error(usage);
    process.exitCode = 1;
  }
}
