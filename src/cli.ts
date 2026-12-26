#!/usr/bin/env bun
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { companion, compile, type Input } from "./herolab";

function prefixed(path: string) {
  const name = basename(path).replace(/^(?:Type20-)+/i, "");
  return join(dirname(path), `Type20-${name}`);
}

export async function buildArtifacts(input = "build", output?: string) {
  const sources =
    input === "build"
      ? [...new Bun.Glob("rules/*.ts").scanSync()].filter((file) => !file.endsWith(".d.ts"))
      : [input];
  const outputs = new Map<string, { path: string; previousName: string; content: string }>();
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
    const file = input !== "build" && output ? output : join("output", `${outputName ?? name + "-DSL"}.${suffix}`);
    const structure = companion(rule);
    const files = [{ path: file, content: xml }];
    if (structure) files.push({ path: file.replace(/(\.user)?$/i, ".aug"), content: compile(structure) });
    for (const { path: requested, content } of files) {
      const path = prefixed(requested);
      if (outputs.has(path.toLowerCase())) throw new Error(`Duplicate output: ${path}`);
      const previousName = originalName ? originalName + (path.endsWith(".aug") ? ".aug" : ".user") : basename(requested);
      outputs.set(path.toLowerCase(), { path, previousName, content });
      await Bun.write(path, content);
    }
    const prefix = xml.match(/debug "(T20 [a-f0-9]{8} \w+) /)?.[1];
    if (prefix) console.log(`Hero Lab Debug Output prefix: ${prefix}`);
  }
  return [...outputs.values()];
}

export async function build(input?: string, output?: string) {
  return (await buildArtifacts(input, output)).map(file => file.path);
}

export async function explainFile(source: string) {
  const { explain } = await import("./explain");
  const { default: rule } = await import(pathToFileURL(resolve(source)).href);
  return explain(rule);
}

if (import.meta.main) {
  if (Bun.argv[2] === "explain") {
    if (!Bun.argv[3] || Bun.argv[4]) throw Error("Usage: type20 explain <rule.ts>");
    console.log(await explainFile(Bun.argv[3]));
  } else {
    for (const path of await build(Bun.argv[2], Bun.argv[3])) console.log(path);
  }
}
