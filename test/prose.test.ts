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

test("catalog descriptions escape XML once and plain strings keep their original meaning", () => {
  const xml = compile(catalog({ name: "Test", records: [
    feat({ id: "fTrail", name: "Trail", description: prose`**Look** for <tracks> & "signs".` }),
    feat({ id: "fPlain", name: "Plain", description: "*literal*\\n{b}existing{/b}" }),
  ] }));
  expect(xml).toContain('description="{b}Look{/b} for &lt;tracks&gt; &amp; &quot;signs&quot;."');
  expect(xml).toContain('description="*literal*\\n{b}existing{/b}"');
});
