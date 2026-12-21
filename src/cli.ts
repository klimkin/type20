#!/usr/bin/env bun
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { companion, compile, type Input } from "./compiler";

export async function build(input = "build", output?: string) {
  const sources =
    input === "build"
      ? [...new Bun.Glob("rules/*.ts").scanSync()].filter((file) => !file.endsWith(".d.ts"))
      : [input];
  const outputs = new Map<string, string>();
  for (const source of sources) {
    const rule: Input = (await import(pathToFileURL(resolve(source)).href)).default;
    const xml = compile(rule);
    const primary = Array.isArray(rule) ? rule[0]! : rule;
    const name = primary.source.name.replace(/[^A-Za-z0-9_-]+/g, "-");
    const suffix = primary.kind === "structure" ? "aug" : "user";
    const file = input !== "build" && output ? output : join("output", `${name}-DSL.${suffix}`);
    const structure = companion(rule);
    const files = [{ path: file, content: xml }];
    if (structure) files.push({ path: file.replace(/(\.user)?$/i, ".aug"), content: compile(structure) });
    for (const { path, content } of files) {
      if (outputs.has(path.toLowerCase())) throw new Error(`Duplicate output: ${path}`);
      outputs.set(path.toLowerCase(), path);
      await Bun.write(path, content);
    }
    const prefix = xml.match(/debug "(T20 [a-f0-9]{8} \w+) /)?.[1];
    if (prefix) console.log(`Hero Lab Debug Output prefix: ${prefix}`);
  }
  return [...outputs.values()];
}

if (import.meta.main) await build(Bun.argv[2], Bun.argv[3]);
