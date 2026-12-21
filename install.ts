import { $ } from "bun";
import { statSync } from "node:fs";
import { rename } from "node:fs/promises";
import { basename, join } from "node:path";
import { buildArtifacts } from "./src/cli";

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
const files = await buildArtifacts(rule);
// Check both halves of a pair before changing either. Hero Lab loads every
// .user and .aug in the directory and rejects duplicate IDs.
const installs = await Promise.all(files.map(async ({ path: file, previousName, content: xml }) => {
  const name = basename(file);
  const path = join(directory, name);
  if (name.toLowerCase() === previousName.toLowerCase()) return { path, xml };
  const target = Bun.file(path);
  const oldPath = join(directory, previousName);
  const legacy = Bun.file(oldPath);
  if (await legacy.exists()) {
    if (await target.exists() || (await legacy.text()) !== xml) {
      throw new Error(`Review and move the older file outside the data directory before installing: ${oldPath}`);
    }
    return { path, xml, oldPath };
  }
  return { path, xml };
}));
for (const { path, xml, oldPath } of installs) {
  if (oldPath) {
    await rename(oldPath, path);
    console.log(`Renamed: ${oldPath} -> ${path}`);
    continue;
  }
  const target = Bun.file(path);
  if ((await target.exists()) && (await target.text()) === xml) {
    console.log(`Already up to date: ${path}`);
    continue;
  }
  await Bun.write(path, xml, { createPath: false });
  console.log(`Installed: ${path}`);
}
