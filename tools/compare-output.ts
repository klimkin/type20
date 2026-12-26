import { stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { prepareArtifacts } from "../src/cli";

// Compare real artifacts from any revision without generating or updating
// snapshots. A changed file is a review prompt, not a failed assertion.
const [dir = "output", ...sources] = Bun.argv.slice(2);
if (!(await stat(dir)).isDirectory()) throw Error("Expected a previous output directory");
const files = await prepareArtifacts(sources.length ? sources : "build");
for (const { path, content } of files) {
  const name = basename(path);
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
