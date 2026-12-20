#!/usr/bin/env bun
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { compile } from "./compiler";
import type { Definition } from "./dsl";

export async function build(input = "build", output?: string) {
  const sources =
    input === "build"
      ? [...new Bun.Glob("rules/*.ts").scanSync()].filter((file) => !file.endsWith(".d.ts"))
      : [input];
  const outputs = new Map<string, string>();
  for (const source of sources) {
    const rule: Definition = (await import(pathToFileURL(resolve(source)).href)).default;
    const xml = compile(rule);
    const name = rule.source.name.replace(/[^A-Za-z0-9_-]+/g, "-");
    const file = input !== "build" && output ? output : join("output", `${name}-DSL.user`);
    if (outputs.has(file.toLowerCase())) throw new Error(`Duplicate output: ${file}`);
    outputs.set(file.toLowerCase(), file);
    await Bun.write(file, xml);
  }
  return [...outputs.values()];
}

if (import.meta.main) await build(Bun.argv[2], Bun.argv[3]);
