import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { verificationWorkspace } from "./workspace";

const dir = verificationWorkspace();

test("every TypeScript example in the docs type-checks against public exports", async () => {
  const root = resolve(".");
  const pkg = await Bun.file("package.json").json();
  const paths = Object.fromEntries(Object.entries<string>(pkg.exports)
    .map(([key, file]) => [pkg.name + key.slice(1), [resolve(file)]]));
  const sources: string[] = [];
  for (const file of new Bun.Glob("docs/**/*.md").scanSync()) {
    const text = await Bun.file(file).text();
    for (const match of text.matchAll(/^ {0,3}```(?:ts|typescript)[ \t]*\r?\n([\s\S]*?)^ {0,3}```/gm)) {
      const code = match[1]!;
      const line = text.slice(0, match.index).split("\n").length;
      const path = join(dir, file + "-" + line + ".ts");
      expect(code.trim(), file + ":" + line).not.toBeEmpty();
      sources.push(path);
      await Bun.write(path, code.replaceAll('"../test/', '"' + root.replaceAll("\\", "/") + '/test/'));
    }
  }
  expect(sources.length).toBeGreaterThan(0);
  const config = join(dir, "tsconfig.json");
  await Bun.write(config, JSON.stringify({
    extends: resolve("tsconfig.json"), include: [], files: sources,
    compilerOptions: { paths, moduleDetection: "force", typeRoots: [resolve("node_modules/@types")] },
  }));
  await Bun.$`bun check --no-script -p ${config}`;
});

function markdownHeadings(text: string) {
  const ids = new Set<string>();
  for (const [, heading] of text.matchAll(/^ {0,3}#{1,6}[ \t]+(.+)$/gm)) {
    const base = heading!.trim().toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, "").replaceAll(" ", "-");
    let id = base;
    for (let i = 1; ids.has(id); i++) id = base + "-" + i;
    ids.add(id);
  }
  return ids;
}

test("local links in the public documentation resolve to files, directories and headings", async () => {
  const pages = new Map<string,string>();
  const guides = new Bun.Glob("docs/**/*.md").scanSync();
  for (const file of ["README.md", "CONTRIBUTING.md", "THIRD_PARTY_NOTICES.md", ...guides]) {
    const text = await Bun.file(file).text();
    pages.set(resolve(file), text.replace(/^ *```[^\n]*\n[\s\S]*?^ *```\s*$/gm, ""));
  }
  const headings = new Map([...pages].map(([file,text]) => [file, markdownHeadings(text)]));
  for (const [file,text] of pages) {
    for (const [link,path,anchor] of text.matchAll(/\]\(([^\s#):]*)(?:#([^\s)]+))?\)/g)) {
      const target = path ? resolve(dirname(file),decodeURIComponent(path)) : file;
      expect(existsSync(target), file+" "+link).toBe(true);
      if (!anchor || !target.endsWith(".md")) continue;
      const ids = headings.get(target);
      expect(ids, file+" "+link).toBeDefined();
      expect(ids!.has(decodeURIComponent(anchor!)), file+" "+link).toBe(true);
    }
  }
});
