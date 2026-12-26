import { buildArtifacts } from "../src/cli";

const files = await buildArtifacts([
  "examples/bellwater/index.ts", "examples/gear.ts",
]);
for (const file of files) console.log(file.path);
