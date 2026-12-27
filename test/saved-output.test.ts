import { expect, test } from "bun:test";
import { prepareArtifacts } from "../src/cli";

for (const file of [...new Bun.Glob("{rules,examples}/**/*.ts").scanSync()].sort()) {
  const source = file.replaceAll("\\", "/");
  if (!(await import("../" + source)).default) continue;
  test(source + " builds the same files as before", async () => {
    for (const { path, content } of await prepareArtifacts(source))
      expect(Buffer.from(content).toString("utf8")).toMatchSnapshot(path.replaceAll("\\", "/"));
  });
}
