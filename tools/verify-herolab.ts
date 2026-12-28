import { paths } from "./arguments";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { build } from "../src/cli";
import { importModule } from "./import-herolab";
import { compareXml, readXml } from "./xml";

export async function verify(paths: string[]) {
  if (!paths.length) throw Error("Supply one or more .user or .aug paths");
  const dist = resolve("dist");
  await mkdir(dist,{ recursive: true });
  const dir = await mkdtemp(join(dist,"verify-"));
  try {
    await Bun.write(join(dir,"tsconfig.json"),JSON.stringify({ extends: "../../tsconfig.json", include: ["*.ts"] }));
    const sources = paths.map((_,i) => join(dir,`source${i}.ts`));
    for (const [i,path] of paths.entries()) await Bun.write(sources[i]!,importModule(path));
    await Bun.$`bun check --no-script -p ${dir}`;
    for (const [i,path] of paths.entries()) {
      const [result] = await build(sources[i]!,join(dir,`rebuilt${i}${extname(path)}`));
      const original = readXml(path);
      compareXml(original,readXml(result!),path);
      console.log(`${path} matched (${[...original.walk()].length} elements)`);
    }
  } finally {
    await rm(dir,{ recursive: true, force: true });
  }
}

if (import.meta.main) await verify(paths());
