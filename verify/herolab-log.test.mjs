import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createReader, parseProbe, startProbeTest } from "../tools/herolab-log.mjs";

const revision = "1234abcd";
const edit = value => `\t214 text field (edit) (settable, string) Value: ${value} ID: 1580`;
const off = edit(`T20:${revision}:10:10:10:OFF`);

test("the reader rejects incomplete, ambiguous or stale snapshots", () => {
  expect(parseProbe(edit("Type20 Check"), revision)).toBeNull();
  expect(parseProbe(edit("T20:1234abcd:10:10"), revision)).toBeNull();
  expect(parseProbe(off.replace("text field (edit)", "pane"), revision)).toBeNull();
  expect(() => parseProbe(off, "abcd1234")).toThrow("Reload");
  expect(() => parseProbe(off + "\n" + off, revision)).toThrow("Multiple");
});

test("only changed probe readings reach the log, without screenshots or unrelated text", async () => {
  const dir = await mkdtemp(join(tmpdir(), "type20-log-"));
  try {
    const source = pathToFileURL(join(dir, "probe.user"));
    const destination = pathToFileURL(join(dir, "probe.log"));
    await writeFile(source, `debug "T20 ${revision} pT20Check "`);
    const tree = [off, off, "", edit(`T20:${revision}:00:01:01:ON`)];
    const sky = {
      list_windows: async () => [{ id: 1, app: "process:C:\\Hero Lab\\HeroLab64.exe" }],
      get_window: async w => w,
      get_window_state: async options => {
        expect(options.include_screenshot).toBe(false);
        return { accessibility: { tree: edit("unrelated") + "\n" + tree.shift() } };
      },
    };
    const sample = await createReader(sky, { source, destination });
    expect((await sample()).label).toBe("OFF");
    expect(await sample()).toBeNull();
    expect(await sample()).toBeNull();
    expect((await sample()).label).toBe("ON");
    const text = await readFile(destination, "utf8");
    expect(text).not.toContain("unrelated");
    const lines = text.trim().split("\n").map(JSON.parse);
    expect(lines).toHaveLength(2);
    expect(lines[0].render).toEqual({ load: 1, on: 0 });
    expect(lines[1].first.on).toBe(0);
    expect(lines[1].preLevel.on).toBe(1);

    const idle = edit(`T20:${revision}:00:00:00:OFF`);
    const on = edit(`T20:${revision}:01:01:01:ON`);
    tree.push(off, off, on, idle);
    const verify = await startProbeTest(sky, { source, destination });
    expect(await verify()).toBe("Check Type20 Check");
    expect(await verify()).toContain("Waiting");
    expect(await verify()).toBe("Uncheck Type20 Check");
    expect(await verify()).toBe("PASS");
    const failed = await startProbeTest(sky, { source, destination });
    tree.push(edit(`T20:${revision}:10:01:10:OFF`));
    await expect(failed()).rejects.toThrow("preLevel");
  } finally {
    await rm(dir, { recursive: true });
  }
});
