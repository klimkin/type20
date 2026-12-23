import { expect, test } from "bun:test";
import { adjustment, program as p } from "type20/core";
import { compile } from "type20/herolab";
import reading from "../rules/harrowing";

const xml = (...effects: p.Effect[]) => compile(adjustment({
  id: "pSupplies",name: "Supplies",programs: [p.on("level",effects)],
}));

test("named fields allocate disjoint ranges and validate before updating a saved value", () => {
  const supply = p.allocate("S2",{ arrows: p.digits(2,4),mode: p.flags("AB"),oil: p.digits() });
  const { arrows,mode,oil } = supply.fields;
  expect(supply.empty).toBe("S244A0");
  const script = xml(supply.init,...supply.verify,oil.put(0,arrows.at(1)),mode.put(0,"B"));
  expect(script).toContain("entry = asc(mid(field[Notes].text,3,1)) - 48");
  expect(script).toContain("left(field[Notes].text,5) & entry & right(field[Notes].text,0)");
  expect(script).toContain('pos("AB",mid(field[Notes].text,digitidx2,1))');
  expect(() => mode.put(0,"X")).toThrow("saved value");
  expect(() => arrows.put(0,10)).toThrow("saved value");
  expect(() => p.allocate("S2",{ total: p.digits(63) })).toThrow("layout");
  // @ts-expect-error A status cell cannot be used as a counter.
  p.increase(p.state.cost,mode.at());
});

test("indexed fields can be grouped, summed and addressed by a runtime key", () => {
  const records = [{ kind: "water",cost: 1 },{ kind: "fuel",cost: 5 },{ kind: "water",cost: 2 }];
  const buckets = p.groups(records,r => r.kind);
  expect(buckets.map(b => b.items.length)).toEqual([2,1]);
  const stock = p.indexed(p.state.notes,3,1,2);
  const effects = p.lookup(p.state.name,buckets,b => b.id,b => [p.set(p.state.cost,p.sum(...b.items.map(r => r.cost)))]);
  const script = xml(...stock.total(p.state.value(),entry => p.digit(entry)),...effects);
  expect(script).toContain("for idx = 0 to 2");
  expect(script).toContain("field[abValue].value += asc(mid(field[Notes].text,2+idx,1)) - 48");
  expect(script).toContain("field[gCost].value = 1 + 2");
  expect(() => stock.at(3)).toThrow("outside");
  expect(() => p.lookup("a",records,r => r.kind,() => [])).toThrow("Duplicate lookup");
});

test("the reading keeps its existing serialized field order", () => {
  expect(compile(reading)).toContain('field[Notes].text = "P1'+"0".repeat(18)+"R".repeat(12)+"0".repeat(12)+'"');
});
