import { $ } from "bun";
import { statSync } from "node:fs";
import { basename, join } from "node:path";
import { build } from "./src/cli";

const args = Bun.argv.slice(2);
const single = args[0] === "--rule";
const rule = single ? args[1] : undefined;
const directory = args[single ? 2 : 0] ?? String.raw`C:\ProgramData\Hero Lab\data\pathfinder`;
if (args.length > (single ? 3 : 1) || (single && (!rule || rule === "build"))) {
  throw new Error("Usage: bun run install [--rule file.ts] [pathfinder-directory]");
}
if (!statSync(directory, { throwIfNoEntry: false })?.isDirectory()) {
  throw new Error(`Pathfinder data directory not found: ${directory}`);
}

await $`bun run check`;
const files = await build(rule);
for (const file of files) {
  const path = join(directory, basename(file));
  const target = Bun.file(path);
  const xml = await Bun.file(file).text();
  if ((await target.exists()) && (await target.text()) === xml) {
    console.log(`Already up to date: ${path}`);
    continue;
  }
  await Bun.write(path, xml, { createPath: false });
  console.log(`Installed: ${path}`);
}
