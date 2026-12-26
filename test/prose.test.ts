import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { catalog, feat, prose } from "type20/pf1";

test("catalog prose folds wrapped lines and keeps paragraphs and explicit breaks", () => {
  const range = 30;
  const description = prose`
    Look for **tracks** within
    ${range} feet of the *camp*.

    **Terrain**\
        Mud     +2\
        Stone   -2
  `;
  expect(description).toBe(
    "Look for {b}tracks{/b} within 30 feet of the {i}camp{/i}.\\n\\n" +
    "{b}Terrain{/b}\\n    Mud     +2\\n    Stone   -2",
  );
});

test("prose leaves multiplication and unmatched markers alone", () => {
  expect(prose`2 * 3 * 4 and *unfinished`).toBe("2 * 3 * 4 and *unfinished");
  expect(prose`**Across
    lines**`).toBe("{b}Across lines{/b}");
  expect(prose``).toBe("");
});

test("footnote markers cannot span paragraphs", () => {
  expect(prose`*First footnote.

    Second footnote* and *ordinary emphasis*.`).toBe("*First footnote.\\n\\nSecond footnote* and {i}ordinary emphasis{/i}.");
  expect(prose`**First

    last**`).toBe("**First\\n\\nlast**");
});

test("escaped asterisks are literal, even inside emphasis", () => {
  expect(prose`Footnote\* and \*literal\* beside *note*.`).toBe("Footnote* and *literal* beside {i}note{/i}.");
  expect(prose`**Cost\* applies** and *one \* two*.`).toBe("{b}Cost* applies{/b} and {i}one * two{/i}.");
});

test("a closing parenthesis permits emphasis next to a level", () => {
  expect(prose`(level 5)*note* and (level 5)**warning**`)
    .toBe("(level 5){i}note{/i} and (level 5){b}warning{/b}");
});

test("compact multiplication stays literal alongside emphasized numbers", () => {
  expect(prose`(5)*(3)*(2) and *3*`).toBe("(5)*(3)*(2) and {i}3{/i}");
  // @ts-expect-error A missing interpolation in a direct build must fail.
  expect(() => prose`Value ${undefined}`).toThrow("Expected text");
  expect(() => prose`Value ${NaN}`).toThrow("finite number");
  expect(prose`5*3*2`).toBe("5*3*2");
  expect(prose`*Damage* is 1d6*2*3, or **30** with a *2* bonus.`)
    .toBe("{i}Damage{/i} is 1d6*2*3, or {b}30{/b} with a {i}2{/i} bonus.");
  expect(prose`${5}*${3}*${2} and 2**3**4`).toBe("5*3*2 and 2**3**4");
});

test("catalog descriptions escape XML once and plain strings keep their original meaning", () => {
  const xml = compile(catalog({ name: "Test", records: [
    feat({ id: "fTrail", name: "Trail", description: prose`**Look** for <tracks> & "signs".` }),
    feat({ id: "fPlain", name: "Plain", description: "*literal*\\n{b}existing{/b}" }),
  ] }));
  expect(xml).toContain('description="{b}Look{/b} for &lt;tracks&gt; &amp; &quot;signs&quot;."');
  expect(xml).toContain('description="*literal*\\n{b}existing{/b}"');
});

test("arithmetic operators inside prose do not consume emphasis delimiters", () => {
  expect(prose`**Damage is 5*3*2**`).toBe("{b}Damage is 5*3*2{/b}");
  expect(prose`(5)*(-3)*(2) and *3* or 2*(-1.5)*4`).toBe("(5)*(-3)*(2) and {i}3{/i} or 2*(-1.5)*4");
  expect(prose`*Damage is 5 * 3 * 2* and **(5)*(-3)*(2)**`)
    .toBe("{i}Damage is 5 * 3 * 2{/i} and {b}(5)*(-3)*(2){/b}");
});

test("numeric emphasis can end immediately before a parenthetical label", () => {
  expect(prose`**5**(Su) and *3*(see text)`).toBe("{b}5{/b}(Su) and {i}3{/i}(see text)");
  expect(prose`**5**(2/day) or *3*(30 ft.)`).toBe("{b}5{/b}(2/day) or {i}3{/i}(30 ft.)");
  expect(prose`*5*(-3)*2*`).toBe("{i}5*(-3)*2{/i}");
  expect(prose`*Damage is 5*(-3)*2*(see text)`).toBe("{i}Damage is 5*(-3)*2{/i}(see text)");
});
