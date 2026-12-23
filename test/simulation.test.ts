import { expect, test } from "bun:test";
import { compareXml, parseXml } from "../tools/xml";
import { script } from "./simulation/script";
import type { Fields } from "./simulation/expressions";

test("the simulator rejects unknown instructions even in unreachable branches", () => {
  expect(() => script("if (0 = 1) then\nperform mystery[Example]\nendif")).toThrow("Unsupported statement");
  expect(() => script("field[x].value = mystery(42)")).toThrow("Unsupported function");
  expect(() => script("if (1 = 1) then\ndone")).toThrow("Missing endif");
  expect(() => script("for i = 1 to 3\nloop")).toThrow("Expected next");
  expect(() => script("field[x].value = field[y].value")({})).toThrow("field[y]");
});

test("one script can run repeatedly with independent locals and a nested early exit", () => {
  const evaluate = script([
    "var total as number",
    "for index = 1 to 5",
    "  total += index * 2 + 1",
    "  if (index = field[stop].value) then",
    '    field[result].text = "count & total = " & total',
    "    done",
    "  endif",
    "next",
    'field[result].text = "finished"',
  ].join("\n"));
  for (const [stop,expected] of [[2,"count & total = 8"],[1,"count & total = 3"],[6,"finished"]] as const) {
    const fields: Fields = {stop};
    evaluate(fields);
    expect(fields.result).toBe(expected);
  }
});

test("XML parsing preserves CDATA, escaped characters, repeated children and script text", () => {
  const doc = parseXml('<document><eval a="A&amp;B">a<![CDATA[ < ]]><![CDATA[b]]><before/><before/></eval></document>');
  const event = doc.one("eval");
  expect(event.text).toBe("a < b");
  expect(event.attr("a")).toBe("A&B");
  expect(event.all("before")).toHaveLength(2);
  expect(() => parseXml("<document><a/>unexpected</document>")).toThrow("mixed content");
  expect(() => parseXml("<document><a></document>")).toThrow();
});

test("only catalog comparison relaxes initializer order and script formatting", () => {
  const doc = (body: string) => parseXml("<document><thing>"+body+"</thing></document>");
  const tag = '<tag group="Helper" tag="A"/>', field = '<fieldval field="x" value="3"/>';
  const left = doc(tag+field+"<eval>~ comment\n  done</eval>");
  const right = doc(field+tag+"<eval>done</eval>");
  compareXml(left,right,"catalog",true);
  expect(() => compareXml(left,right,"import")).toThrow();
  expect(() => compareXml(left,doc(field+tag+"<eval>doneif (x)</eval>"),"catalog",true)).toThrow("statement 1");
  expect(() => compareXml(left,doc(field+tag+tag+"<eval>done</eval>"),"catalog",true)).toThrow("child count");
  const a = '<bootstrap thing="a"/>', b = '<bootstrap thing="b"/>';
  expect(() => compareXml(doc(a+b),doc(b+a),"catalog",true)).toThrow("thing differs");
});
