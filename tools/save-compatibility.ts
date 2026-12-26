import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { companion, compile, type Input } from "../src/herolab";
import { savedState } from "../src/compiler/saved-state";
import { lower } from "../src/patterns/plan";
import { poolPlan } from "../src/pf1/pool-plan";
import { textSlots } from "../src/pf1/adjustment-entries";
import { parseXml, type Element } from "./xml";

// Keep one entry per persisted identity or slot. Labels, script priorities
// and default amounts can change without reinterpreting an existing save.
type Layout = Record<string, string>;
export type Snapshot = Record<string, Layout>;

type Role = [operation: string, slots: string, amount: string];

// Use the compiler's indentation to keep enclosing tests and loops
// without making sibling order part of a saved input's identity.
function* scopedLines(script: string) {
  const parents: { indent: number; statement: string }[] = [];
  for (const line of script.split("\n")) {
    const statement = line.trimStart();
    if (!statement) continue;
    const indent = line.length - statement.length;
    while (parents.length && parents.at(-1)!.indent >= indent) parents.pop();
    parents.push({ indent, statement });
    yield parents.map(p => p.statement).join(" / ");
  }
}

function inputRoles(thing: Element, records: Map<string, Element>, kind: "text" | "menu") {
  const reference = kind === "menu" ? /(root\.)?field\[(pChosen2?|usrChosen[12])\]\.chosen\b/g
    : /(root\.)?field\[(pSource|pDuration)\]\.text\b/g;
  const children = thing.all("bootstrap").map(b => records.get(b.attr("thing")));
  const roles: Role[] = [];
  for (const owner of new Set([thing, ...children])) {
    if (!owner) continue;
    for (const script of owner.all("eval")) for (const line of scopedLines(script.text)) {
      const slots: string[] = [];
      const operation = line.replace(reference,
        (match, root, field) => {
          if (!!root !== (owner !== thing)) return match;
          slots.push(field);
          return kind === "menu" ? "choice" : "text";
        });
      if (!slots.length) continue;
      const amount = /[+-]= (-?\d+)$/.exec(operation)?.[1] ?? "";
      const role = owner.attr("id") + " " + operation.replace(/([+-]= )-?\d+$/, "$1#");
      roles.push([role, slots.join(","), amount]);
    }
  }
  return roles;
}

// A changed amount alone is safe. A surviving amount moving between
// otherwise identical operations distinguishes a swap from reordered code.
function retainedRoles(previous: string, next: string) {
  const before: Role[] = JSON.parse(previous);
  const after: Role[] = JSON.parse(next);
  return before.every(([role, slots, amount]) => {
    const sameRole = after.filter(([key]) => key === role);
    const exact = sameRole.filter(([, , value]) => value === amount);
    return (exact.length ? exact : sameRole).some(([, binding]) => binding === slots);
  });
}

function controls(thing: Element, layout: Layout, records: Map<string, Element>) {
  const id = thing.attr("id");
  layout[id] = thing.attr("compset");
  const fields = new Map(thing.all("fieldval").map(f => [f.attr("field"), f.attr("value")]));
  for (const script of thing.all("eval")) {
    // Definition menus must initialize their criteria at run time.
    for (const [, field, value] of script.text.matchAll(/^field\[(pUsePicks2?|pCandExpr2?)\]\.(?:text|value) = (.+)$/gm))
      fields.set(field!, value!);
  }
  for (const tag of thing.all("tag")) {
    const group = tag.attr("group");
    const slot = /^ChooseSrc([12])$/.exec(group)?.[1];
    if (layout[id] === "Feat" && slot) {
      const filter = fields.get("usrCandid" + slot) ?? "";
      layout[id + "/menu " + slot] = [tag.attr("tag"), filter].join(" ").trim();
      continue;
    }
    if (group !== "Adjustment" && group !== "Adjust2nd") continue;
    const suffix = group === "Adjustment" ? "" : "2";
    const mode = fields.get("pUsePicks" + suffix) ?? "native";
    const filter = fields.get("pCandExpr" + suffix) ?? "";
    layout[id + "/menu " + (suffix || "1")] = [tag.attr("tag"), mode, filter].join(" ").trim();
  }
  if (layout[id + "/menu 1"]) layout[id + "/menu roles"] = JSON.stringify(inputRoles(thing, records, "menu").sort());
  for (const [min, max] of [["pMinimum","pMaximum"], ["actUserMin","actUserMax"]] as const)
    if (fields.has(min) || fields.has(max)) layout[id + "/" + min] = fields.get(min) + ".." + fields.get(max);
  for (const child of thing.all("child")) layout[id + "/child"] = child.attr("entity");
  const instances = thing.all("bootstrap").flatMap(b => b.all("assignval")
    .filter(a => a.attr("field") === "abValue2").map(a => b.attr("thing") + "=" + a.attr("value")));
  if (instances.length) layout[id + "/activations"] = instances.join(" ");
}

function definitions(xml: string, layout: Layout) {
  const root = parseXml(xml);
  const records = new Map(root.all("thing").map(t => [t.attr("id"), t]));
  for (const thing of records.values()) controls(thing, layout, records);
  for (const entity of root.all("entity")) layout["entity/" + entity.attr("id")] = entity.attr("form");
  for (const parent of root.children) for (const portal of parent.all("portal")) {
    for (const menu of portal.children) {
      if (!menu.tag.startsWith("menu_") && menu.tag !== "incrementer") continue;
      const { field, component, usepicks } = menu.attributes;
      const criteria = menu.all("candidate").map(c => c.text);
      const options = menu.all("choice").map(c => c.attr("value"));
      layout[parent.attr("id") + "/" + portal.attr("id")] =
        [field, menu.tag, component, usepicks, ...criteria, ...options].filter(Boolean).join(" ");
    }
  }
  return records;
}

export function saveLayout(input: Input): Layout {
  const layout: Layout = {};
  const records = definitions(compile(input), layout);
  const extra = companion(input);
  if (extra) definitions(compile(extra), layout);

  // Generated scripts do not retain the names of the packed cells.
  // Read the same allocation and key tables the compiler uses.
  for (const rule of "kind" in input ? [input] : input) {
    // Track only declared text controls. Row and pool trackers also use
    // these fields, but their storage formats have separate checks.
    if (rule.kind === "adjustment") {
      const texts = rule.inputs?.filter(input => input.kind === "text");
      if (texts?.length) {
        const roles = inputRoles(records.get(rule.id)!, records, "text");
        texts.forEach(({ initial }, i) => {
          const field = textSlots[i]!;
          layout[rule.id + "/text " + (i + 1)] = field;
          roles.push(["default", field, initial]);
        });
        layout[rule.id + "/text roles"] = JSON.stringify(roles.sort());
      }
    }
    if (rule.kind === "adjustment" && rule.editor && "labels" in rule.editor) {
      const { backing, empty } = savedState(rule.editor.labels.length).layout;
      layout[rule.id + "/counters"] = JSON.stringify([backing.id, empty, ...rule.editor.labels]);
    }
    if (rule.kind === "data" && "purchaseRanges" in rule && Array.isArray(rule.purchaseRanges))
      for (const { id, min, max } of rule.purchaseRanges) layout[id + "/purchase range"] = min + ".." + max;
    if (rule.kind !== "rows") continue;
    const plan = lower(rule);
    layout[rule.id + "/keys"] = [plan.n, ...plan.checks.map(c => plan.targetCode(c.key) + "=" + c.key).sort(),
      ...plan.mods.map(m => plan.modifierCode(m.key) + "=" + m.key).sort()].join(" ");
    if (!plan.prefix) {
      // Each saved row carries a lifetime flag and a two-character pair.
      // A draw can offer the same pair with both lifetimes in any order.
      for (const { keys, flags } of plan.cases) for (const [i, flag] of [...flags].entries()) {
        const pair = keys.slice(2 * i, 2 * i + 2);
        const lifetime = flag === "P" ? "persistent" : "consumable";
        layout[rule.id + "/row " + pair + " " + lifetime] = "allowed";
      }
      continue;
    }
    const { state, pools, choices, policy } = poolPlan(plan);
    if (plan.poolView === "effects")
      choices.forEach((input,i) => { layout[rule.id + "/choice " + (i+1)] = input; });
    if (pools.some(p => p.consumable)) {
      layout[rule.id + "/activation policy"] = [
        policy.cost, policy.prepaid ? "activate" : "deactivate",
        policy.exclusive ? "exclusive" : "independent", policy.pause ? "pause" : "release",
      ].join(" ");
    }
    const { backing, empty } = state.layout;
    const offsets = [state.counts, state.status, state.spent].map(cell => cell.start + ":" + cell.count);
    layout[rule.id + "/storage"] = [backing.id, empty, state.codec.alphabet, state.statuses, ...offsets].join(" ");
    layout[rule.id + "/pools"] = pools.map(p => p.key + ":" + p.slot).join(" ");
  }
  return layout;
}

export function incompatibilities(previous: Snapshot, next: Snapshot) {
  const errors: string[] = [];
  for (const [file, layout] of Object.entries(previous)) {
    if (!Object.hasOwn(next, file)) {
      errors.push(file + " is missing");
      continue;
    }
    for (const [slot, expected] of Object.entries(layout)) {
      const actual = next[file]![slot];
      if (slot.endsWith("/menu roles") || slot.endsWith("/text roles")) {
        // Only two text inputs or two menus with identical candidates
        // need their roles compared. Distinct menus identify themselves.
        const first = slot.replace(/roles$/, "1"), second = slot.replace(/roles$/, "2");
        const ambiguous = (entry: Layout) => !!entry[second] &&
          (slot.endsWith("/text roles") || entry[first] === entry[second]);
        if (!ambiguous(layout) && !ambiguous(next[file]!)) continue;
        if (actual && retainedRoles(expected, actual)) continue;
      }
      if (actual !== expected)
        errors.push(`${file} ${slot}: expected ${expected}, found ${actual ?? "missing"}`);
    }
  }
  return errors;
}

export async function currentSnapshot(): Promise<Snapshot> {
  const snapshot: Snapshot = {};
  for (const path of [...new Bun.Glob("{diagnostics,examples,rules}/**/*.ts").scanSync()].sort()) {
    const { default: rule }: { default?: Input } = await import(pathToFileURL(resolve(path)).href);
    if (rule) snapshot[path.replaceAll("\\", "/")] = saveLayout(rule);
  }
  return snapshot;
}

export const baseline = new URL("../verify/fixtures/save-layouts.json", import.meta.url);
if (import.meta.main) {
  const next = await currentSnapshot();
  if (Bun.argv[2] === "--write") {
    await Bun.write(baseline, JSON.stringify(next, null, 2) + "\n");
  } else {
    const errors = incompatibilities(await Bun.file(baseline).json(), next);
    if (errors.length) throw Error("Saved character compatibility failed\n" + errors.join("\n"));
    console.log("Saved character layouts verified");
  }
}
