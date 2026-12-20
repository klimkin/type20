#!/usr/bin/env bun
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { compile } from "./compiler";
import type { Definition } from "./dsl";

const outputs = new Set<string>();

async function build(input: string, output?: string) {
  const { default: rule }: { default: Definition } = await import(pathToFileURL(resolve(input)).href);
  const xml = compile(rule);
  const name = rule.source.name.replace(/[^A-Za-z0-9_-]+/g, "-");
  const file = output ?? join("output", `${name}-DSL.user`);
  if (outputs.has(file.toLowerCase())) throw new Error(`Duplicate output: ${file}`);
  outputs.add(file.toLowerCase());
  await Bun.write(file, xml);
}

const [input, output] = Bun.argv.slice(2);
if (input && input !== "build") {
  await build(input, output);
} else {
  for (const source of new Bun.Glob("rules/*.ts").scanSync()) {
    if (!source.endsWith(".d.ts")) await build(source);
  }
}
