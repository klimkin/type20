import { appendFile, mkdir, readFile } from "node:fs/promises";

const output = new URL("../output/", import.meta.url);
const log = new URL("herolab.log", output);
const probe = new URL("Type20-Check-DSL.user", output);

// Only accept a complete probe record from a Windows edit control.
export function parseProbe(tree, revision) {
  const pattern = /^\s*\d+ text field \(edit\)[^\r\n]*? Value: (T20:([a-f0-9]{8}):([01]{2}):([01]{2}):([01]{2}):(OFF|ON)) ID: \d+\s*$/gm;
  const matches = [...tree.matchAll(pattern)];
  if (matches.length > 1) throw new Error("Multiple Type20 checks visible");
  if (!matches.length) return null;
  const [, token, build, first, preLevel, render, label] = matches[0];
  if (build !== revision) throw new Error(`Expected probe ${revision}, found ${build}. Reload Pathfinder.`);
  const phase = (bits) => ({ load: Number(bits[0]), on: Number(bits[1]) });
  return { token, build, first: phase(first), preLevel: phase(preLevel), render: phase(render), label };
}

export async function createReader(sky, { source = probe, destination = log } = {}) {
  const xml = await readFile(source, "utf8");
  const revision = xml.match(/debug "T20 ([a-f0-9]{8}) pT20Check /)?.[1];
  if (!revision) throw new Error("Run bun run probe before reading Type20 Check");
  const windows = (await sky.list_windows()).filter(w => /[\\/]HeroLab(?:64)?\.exe$/i.test(w.app));
  if (windows.length !== 1) throw new Error("Expected one open Hero Lab window");
  const { id, app } = windows[0];
  const window = await sky.get_window({ id, app });
  let previous;
  return async function sample() {
    const state = await sky.get_window_state({ window, include_text: true, include_screenshot: false });
    const record = parseProbe(state.accessibility?.tree ?? "", revision);
    if (!record || record.token === previous) return null;
    const { token, ...fields } = record;
    const entry = { observedAt: new Date().toISOString(), ...fields };
    await mkdir(new URL("./", destination), { recursive: true });
    await appendFile(destination, JSON.stringify(entry) + "\n");
    previous = token;
    return entry;
  };
}

// Use a fresh reader so earlier log entries cannot satisfy a live test.
export async function startProbeTest(sky, options) {
  const sample = await createReader(sky, options);
  const steps = [
    ["10", "OFF", "Check Type20 Check"],
    ["01", "ON", "Uncheck Type20 Check"],
    ["00", "OFF", "PASS"],
  ];
  return async function verify() {
    if (!steps.length) throw new Error("Probe test already completed");
    const record = await sample();
    if (!record) return "Waiting for a new probe snapshot";
    const [bits, label, next] = steps[0];
    for (const key of ["first", "preLevel", "render"]) {
      const { load, on } = record[key];
      if (`${load}${on}` !== bits) throw new Error(`${key}: expected ${bits}, got ${load}${on}`);
    }
    if (record.label !== label) throw new Error(`Expected ${label}, got ${record.label}`);
    steps.shift();
    return next;
  };
}

// Keep each poll batch within the host's per-call limit on accessibility reads.
export async function pollProbe(sample) {
  let written = 0;
  for (let i = 0; i < 5; i++) {
    if (i) await new Promise(resolve => setTimeout(resolve, 750));
    if (await sample()) written++;
  }
  return written;
}
