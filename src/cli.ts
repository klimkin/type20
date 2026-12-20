#!/usr/bin/env node
import { globSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { compile } from "./compiler";
import type { Definition } from "./dsl";

const outputs = new Set<string>();

function build(input: string, output?: string) {
  const rule: Definition = require(resolve(input)).default;
  const xml = compile(rule);
  const name = rule.source.name.replace(/[^A-Za-z0-9_-]+/g, "-");
  const file = output ?? join("output", `${name}-DSL.user`);
  if (outputs.has(file.toLowerCase())) throw new Error(`Duplicate output: ${file}`);
  outputs.add(file.toLowerCase());
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, xml, "ascii");
}

const [input, output] = process.argv.slice(2);
if (input && input !== "build") {
  build(input, output);
} else {
  // Scan sources so a removed rule's stale JavaScript cannot run.
  for (const source of globSync("rules/*.ts", { exclude: ["**/*.d.ts"] })) {
    build(join("dist", source.replace(/\.ts$/, ".js")));
  }
}
