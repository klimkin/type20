import { expect, test } from "bun:test";
import { companion, compile } from "type20/herolab";
import { parseXml } from "../tools/xml";
import rules, { outputName } from "../rules/beast-shape";
import { script } from "./simulation/script";

// docs/poly-form.md: each rank inherits only its own native PolyAllow tags.
test("bundling ranks keeps each form's eligibility separate", () => {
  const doc = parseXml(compile([...rules].reverse()));
  const permissions = ["PolyAllow.A","PolyAllow.B","PolyAllow.C"];
  const definitions = Object.fromEntries([1,2,3,4].map(rank => [
    "pBeasShap"+rank,{ fields:{},tags:["Helper.NoIncr",...permissions.slice(0,rank-1)] },
  ]));
  for (const rank of [4,1,3,2]) {
    const setup = doc.one("thing",{id:"pT20Beast"+rank}).one("eval",{phase:"First",priority:"100"});
    const tags: string[] = [];
    script(setup.text,"First",doc.procedures)({}, {definitions,tags,knownTags:permissions});
    expect(tags).toEqual(permissions.slice(0,rank-1));
  }
});

test("production keeps its four saved IDs and delegates every rank to Pathfinder", () => {
  expect(outputName).toBe("Beast-Shape");
  expect(companion(rules)).toBeUndefined();
  expect(rules).toHaveLength(4);
  for (const [index, rule] of rules.entries()) {
    const rank = index + 1;
    expect(rule.id).toBe(`pT20Beast${rank}`);
    expect(rule.placement).toBe("spell");
    const xml = compile(rule);
    expect(xml).toContain('field="pDuration" value="1 min./level"');
    expect(xml).toContain('<child entity="PolyForm"/>');
    expect(xml).toContain(`state.thing[pBeasShap${rank}].tagids[PolyAllow.?,","]`);
    expect(xml).toContain('<tag group="Helper" tag="AdjPolymor"/>');
    const jobs = parseXml(xml).one("thing").all("eval").filter(job => job.text.includes("call Pha"));
    expect(jobs.map(job => [job.attr("phase"), job.attr("priority"), job.text.trim()])).toEqual([
      ["First", "200", `call Pha1BeaSh${rank}`],
      ["First", "250", `call Pha2BeaSh${rank}`],
      ["First", "10000", `call Pha3BeaSh${rank}`],
    ]);
    expect(xml).toContain("foreach pick in gizmo from BaseRace");
    expect(xml).toContain('foreach pick in gizmo from BaseNatWep where "Helper.AllwFormAb"');
  }
});

test("the production file has no local races, menu records, attack grants or stat overrides", () => {
  const xml = compile(rules);
  expect(xml.match(/<thing /g)).toHaveLength(4);
  expect(xml).not.toMatch(/SelectHelp|t20B\d|<bootstrap|<minion|pChosen|hero\.child|herofield|\b\d+d\d+\b/);
});
