import { argumentsFor } from "./arguments";
import { buildArtifacts, prepareArtifacts } from "../src/cli";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { verify } from "./verify-herolab";

const catalogs = [
  "examples/river-patrol.ts", "examples/bellwater/index.ts", "examples/advanced/outfitter.ts", "examples/gear.ts",
  "examples/communal-spell.ts",
];

const { values } = argumentsFor({ options: { verify: { type: "boolean" } } });
if (values.verify) {
  const files = await prepareArtifacts(catalogs);
  const dir = await mkdtemp(join(tmpdir(), "type20-catalogs-"));
  try {
    const paths = [];
    for (const file of files) {
      const path = join(dir, basename(file.path));
      await writeFile(path, file.content);
      paths.push(path);
    }
    await verify(paths);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
} else {
  for (const file of await buildArtifacts(catalogs)) console.log(file.path);
}
