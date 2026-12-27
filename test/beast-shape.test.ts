import { expect, test } from "bun:test";
import { companion, compile } from "type20/herolab";
import { parseXml } from "../tools/xml";
import rules, { outputName } from "../rules/beast-shape";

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
