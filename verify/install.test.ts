import { $ } from "bun";
import { expect, test } from "bun:test";
import { mkdir, readdir, rename } from "node:fs/promises";
import { join, resolve } from "node:path";
import { verificationWorkspace } from "./workspace";

const workspace = verificationWorkspace();

test("installation checks both legacy files before moving either", async () => {
  // Build outside the checkout and always supply an explicit disposable destination.
  const target = join(workspace, "data");
  await mkdir(target);
  const project = resolve("tsconfig.json").replaceAll("\\", "/");
  await Bun.write(join(workspace, "package.json"), JSON.stringify({
    scripts: { check: 'bun check --no-script -p "' + project + '"' },
  }));
  const install = () => $`bun ${resolve("install.ts")} --rule ${resolve("rules/harrowing.ts")} ${target}`
    .cwd(workspace).quiet().nothrow();
  const names = ["Harrowing-DSL.user", "Harrowing-DSL.aug"];
  const current = names.map(name => "Type20-" + name);
  const files = async () => Promise.all((await readdir(target)).sort().map(async name =>
    [name, await Bun.file(join(target, name)).text()] as const));
  const first = await install();
  expect(first.exitCode, first.stderr.toString()).toBe(0);
  const initial = await files();
  expect(initial.map(([name]) => name)).toEqual([...current].sort());
  for (const name of names) await rename(join(target, "Type20-" + name), join(target, name));
  const legacy = await files();
  for (const [name, text] of legacy) {
    await Bun.write(join(target, name), "local edit");
    const before = await files();
    const failed = await install();
    expect(failed.exitCode).not.toBe(0);
    expect(failed.stderr.toString()).toContain(name);
    expect(await files()).toEqual(before);
    await Bun.write(join(target, name), text);
  }
  expect((await install()).exitCode).toBe(0);
  expect(await files()).toEqual(initial);
}, 30000);
