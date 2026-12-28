import { argumentsFor } from "./arguments";
import { buildArtifacts } from "../src/cli";

argumentsFor({});
const files = await buildArtifacts([
  "examples/bellwater/index.ts", "examples/gear.ts",
]);
for (const file of files) console.log(file.path);
