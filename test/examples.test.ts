import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { imports, lintOutput } from "./imports";
import { senses, skills } from "type20/pf1";
import * as references from "../src/pf1/references";

const ts = new Bun.Transpiler({ loader: "ts" });

// Derive the reserved literals from the same vocabulary that authors import.
// An author can still assign local IDs and reference unlisted external records.
const nativeIds = new Set([
  senses.darkvision(60).id, senses.blindsense(30).id, senses.tremorsense(30).id,
  "EquipOff", "AlterSelf", "UserParent", "BbnRagePow", "BbnRaPowUn", "BbnRaPoSta", "Raging", "RageStance",
]);
for (const group of [skills, ...Object.values(references)]) {
  if (typeof group === "function") continue;
  for (const ref of Object.values(group)) {
    if ("source" in ref) {
      nativeIds.add(ref.source);
      if (ref.parent) nativeIds.add(ref.parent);
    } else if (!("name" in ref) || ref.name !== ref.id) nativeIds.add(ref.id);
  }
}

// Inspect syntax so that aliases and destructuring cannot expose internals.
function checkAccess(source?: string) {
  const internal = "/^(identity|target|id|field|component)$/";
  const rules = ["MemberExpression[computed=false][property.name", "MemberExpression[property.value",
    "ObjectPattern > Property[key.name", "ObjectPattern > Property[key.value"]
    .map(selector => selector + "=" + internal + "]");
  rules.push("MemberExpression[computed=true] > TemplateLiteral[expressions.length=0] > TemplateElement[value.raw=" + internal + "]");
  const args = source === undefined ? ["examples", "--ignore-pattern=examples/advanced/**"] :
    ["--stdin", "--stdin-filename=trial.ts"];
  const result = Bun.spawnSync([process.execPath, "lint", "--format=json", "--no-inline-config",
    "--rule", "no-restricted-syntax: " + JSON.stringify(["error", ...rules]), ...args],
    source === undefined ? {} : { stdin: Buffer.from(source) });
  if (!JSON.parse(lintOutput(result)).length) throw Error("Lint examined no examples");
}

function checkVocabulary(source: string, file: string) {
  // Strip comments and types, then keep descriptions out of the syntax checks.
  const code = ts.transformSync(source).replace(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g,
    (_, _quote, value: string, offset: number, js: string) => {
      const property = js.slice(0, offset).match(/(\w+):\s*$/)?.[1];
      const reference = property === "id" && /\b(?:slot|size|role|alignment):\s*\{\s*id:\s*$/.test(js.slice(0, offset));
      if ((property === "id" && !reference) || property === "name" || property === "description" || property === "summary") return '""';
      if (reference || nativeIds.has(value) || /^man[A-Z]\w+$/.test(value) ||
          (property === "damageType" && /^[BPS]$/.test(value)) ||
          (property === "role" && /^(Spell|Combat)$/.test(value)))
        throw Error(`${file}: use a Pathfinder name for ${value}`);
      return '""';
    });
  expect(code, file).not.toMatch(/\b(?:classId|className|categoryName|requiresState|exclusiveGroup|parent|editor|storage|programs|setup)\s*:/);
}

function checkImports(path: string, source?: string) {
  for (const { file, specifier, target } of imports(path, source)) {
    const advanced = file.startsWith("examples/advanced/");
    const diagnostic = file.startsWith("diagnostics/");
    if (["type20/pf1", "type20/bonus-items", "type20/custom-forms"].includes(specifier)) continue;
    if ((advanced || diagnostic) && specifier === "type20/core") continue;
    if (diagnostic && specifier === "type20/herolab") continue;
    if (diagnostic && target?.startsWith("diagnostics/")) continue;
    if ((diagnostic || file.startsWith("rules/")) && target?.startsWith("rules/")) continue;
    if (file.startsWith("examples/") && target?.startsWith("examples/") &&
        (advanced || !/^examples\/advanced(?:\/|$)/.test(target))) continue;
    throw Error(`${file} imports ${specifier}`);
  }
}

for (const directory of ["rules", "diagnostics", "examples"]) {
  test(directory + " import only their allowed public APIs and local helpers", () => checkImports(directory));
}

// Each import fixture starts its own lint process.
for (const root of ["rules", "diagnostics"]) {
  const file = root + "/nested/trial.ts";
  for (const code of [
    'import type { Program } from "../../src/compiler/program"',
    'export * from "../../src/pf1/validation"',
    'await import("../../src/cli" as const)',
    'require(("type20/src/compiler" satisfies string)!)',
  ]) test(root + " rejects " + code, () => {
    expect(() => checkImports(file, code)).toThrow("trial.ts imports");
  });
  test(root + " accepts public imports and local re-exports", () => {
    checkImports(file, 'import "type20/pf1"; export * from "../shared"');
  });
}

for (const specifier of ["type20/core", "type20/herolab", "../diagnostics/probe"])
  test("rules cannot depend on " + specifier, () => {
    expect(() => checkImports("rules/trial.ts", `import "${specifier}"`)).toThrow("trial.ts imports");
  });
test("diagnostics can use low-level entry points and rules", () => {
  checkImports("diagnostics/trial.ts", 'import "type20/herolab"; import "type20/core"; import "../rules/beast-shape"');
});

test("ordinary examples use game terms and public Pathfinder builders", () => {
  checkAccess();
  for (const path of new Bun.Glob("examples/**/*.ts").scanSync()) {
    const file = path.replaceAll("\\", "/");
    const advanced = file.startsWith("examples/advanced/");
    const source = readFileSync(file, "utf8");
    expect(source, file).not.toMatch(/dataFile|<thing|#apply|field\[|hero\.child|\.user|\.aug|Bun\./);
    if (!advanced) checkVocabulary(source, file);
  }
});

for (const [code, reason] of [
  ['await import("type20/core" as const)', "imports type20/core"],
  ['import type { Program } from "../src/compiler/program"; export type { Program };', "trial.ts imports ../src/compiler/program"],
  ['export type * from "./advanced/watch-editor"', "imports ./advanced/"],
] as const) test("ordinary examples reject " + code, () => {
  expect(() => checkImports("examples/trial.ts", code)).toThrow(reason);
});
test("ordinary examples allow public types and ignore strings and comments", () => {
  checkImports("examples/trial.ts", `// import type { Program } from "../src/compiler/program"
    export const label = "from '../src/program'";
    export type { Action } from "type20/pf1";
    export * from "./bellwater";
  `);
});
test("advanced examples can re-export editor types", () => {
  checkImports("examples/advanced/trial.ts", 'export type { TrackerEditor } from "type20/core"');
});

test("the example check distinguishes references from authored IDs and prose", () => {
  for (const expression of [
    '{ damageType: "B" }', '{ role: "Spell" }', '["manGrapple"]', '["skFly"]', 'innate.atWill("spMajoIma3", subtype)',
    '{ slot: { id: "EquipOff" } }', '{ role: { id: "Spell" } }', 'innate.rated("raDarkVis", 60)',
    '{ slot: "EquipOff" }', '{ classId: "external" }', '{ parent: "PCHeader" }',
  ]) {
    expect(() => checkVocabulary("export default " + expression, "trial.ts"), expression).toThrow();
  }
  checkAccess('export default { id: "pWalk", description: "Read .target" }');
  checkVocabulary(`// hero.target
    export default { id: "pT20Walk", name: "Troll", description: "Read the .target property", spell: spells.light };
  `, "trial.ts");
});

for (const source of [
  "export default feat.identity.id", "export default flankingBonus.target",
  'export default skills.fly[`id`]', 'export default equipment.furs["id"]', "export const { id } = skills.stealth",
  "const { id: alias } = skills.fly; export default alias",
]) test("examples cannot expose internals through " + source, () => {
  expect(() => checkAccess(source)).toThrow("no-restricted-syntax");
});
