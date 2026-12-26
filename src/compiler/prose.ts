/** Wrap prose freely. A blank line starts a paragraph and a final backslash forces a line break. */
export function prose(parts: TemplateStringsArray, ...values: (string | number)[]): string {
  if (values.some(value => typeof value !== "string" && !Number.isFinite(value)))
    throw Error("Expected text or a finite number in prose");
  const lines = String.raw(parts, ...values).replace(/\r\n?/g, "\n").split("\n");
  const margins = lines.slice(1).filter(line => line.trim()).map(line => line.search(/\S/));
  const indent = margins.length ? Math.min(...margins) : 0;
  const text = lines.map((line, i) => (i === 0 ? line : line.slice(indent)).trimEnd()).join("\n").trim();

  const wrapped = text.replace(/\\?\n+/g, gap => {
    if (gap === "\n") return " ";
    if (gap === "\\\n") return "\\n";
    return "\\n\\n";
  });

  return wrapped.split("\\n\\n").map(emphasize).join("\\n\\n");
}

function emphasize(paragraph: string) {
  let result = "", cursor = 0;
  let open: { start: number; marker: string } | undefined;
  for (const match of paragraph.matchAll(/\\\*|\*+/g)) {
    const marker = match[0], start = match.index;
    if (marker === "\\*") continue;
    const before = paragraph[start - 1] ?? "";
    const after = paragraph[start + marker.length] ?? "";
    // A parenthetical label can follow emphasis. Only a numeric factor
    // such as (-3) makes the preceding asterisk a multiplication sign.
    const suffix = paragraph.slice(start + marker.length);
    if (/[\d)]/.test(before) && /^(?:[+-]?(?:\d|\.\d)|\(\s*[+-]?(?:\d+\.?\d*|\.\d+)\s*\))/.test(suffix)) continue;
    if (open?.marker === marker && !/\s/.test(before) && !/\d/.test(after)) {
      const body = paragraph.slice(open.start + marker.length, start);
      const tag = marker === "**" ? "b" : "i";
      result += paragraph.slice(cursor, open.start) + `{${tag}}${body}{/${tag}}`;
      cursor = start + marker.length;
      open = undefined;
    } else if (marker.length <= 2 && !/\d/.test(before) && /\S/.test(after)) {
      open = { start, marker };
    }
  }
  return (result + paragraph.slice(cursor)).replaceAll("\\*", "*");
}
