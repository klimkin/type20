import { paths } from "./arguments";
import { stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { prepareArtifacts } from "../src/cli";

// Compare real artifacts from any revision without generating or updating
// snapshots. A changed file is a review prompt, not a failed assertion.
const [dir = "output", ...sources] = paths();
if (!(await stat(dir)).isDirectory()) throw Error("Expected a previous output directory");
const files = await prepareArtifacts(sources.length ? sources : "build");
const currentNames = new Set(files.map(f => basename(f.path).toLowerCase()));
for (const { path, content } of files) {
  const name = basename(path);
  if (name.endsWith(".user")) {
    const companion = name.slice(0, -5) + ".aug";
    if (!currentNames.has(companion.toLowerCase()) && await Bun.file(join(dir, companion)).exists())
      console.log("Previous only   " + companion);
  }
  const previous = Bun.file(join(dir, name));
  const current = Buffer.from(content);
  if (!await previous.exists()) {
    console.log(`New       ${name} (${current.length} bytes)`);
    continue;
  }
  const before = await previous.bytes();
  const change = current.length - before.length;
  console.log(current.equals(before) ? "Unchanged " + name :
    `Changed   ${name} (${change > 0 ? "+" : ""}${change} bytes)`);
}
