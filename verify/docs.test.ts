import { expect, test } from "bun:test";
import { join, resolve } from "node:path";
import { verificationWorkspace } from "./workspace";

const dir = verificationWorkspace();

test("standalone TypeScript examples in the docs type-check against public exports", async () => {
  const root = resolve(".");
  const pkg = await Bun.file("package.json").json();
  const paths = Object.fromEntries(Object.entries<string>(pkg.exports)
    .map(([key, file]) => [pkg.name + key.slice(1), [resolve(file)]]));
  const sources: string[] = [];
  for (const file of new Bun.Glob("docs/**/*.md").scanSync()) {
    const text = await Bun.file(file).text();
    // Fragments that borrow bindings from surrounding prose are not modules.
    for (const match of text.matchAll(/^```ts\r?\n([\s\S]*?)^```/gm)) {
      const code = match[1]!;
      if (!/^import /m.test(code)) continue;
      const line = text.slice(0, match.index).split("\n").length;
      const path = join(dir, file + "-" + line + ".ts");
      sources.push(path);
      await Bun.write(path, code.replaceAll('"../test/', '"' + root.replaceAll("\\", "/") + '/test/'));
    }
  }
  expect(sources.length).toBeGreaterThan(0);
  const config = join(dir, "tsconfig.json");
  await Bun.write(config, JSON.stringify({
    extends: resolve("tsconfig.json"), include: [], files: sources,
    compilerOptions: { paths, typeRoots: [resolve("node_modules/@types")] },
  }));
  await Bun.$`bun check --no-script -p ${config}`;
});
