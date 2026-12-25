/** Wrap prose freely. A blank line starts a paragraph and a final backslash forces a line break. */
export function prose(parts: TemplateStringsArray, ...values: (string | number)[]): string {
  const lines = String.raw(parts, ...values).replace(/\r\n?/g, "\n").split("\n");
  const margins = lines.slice(1).filter(line => line.trim()).map(line => line.search(/\S/));
  const indent = margins.length ? Math.min(...margins) : 0;
  const text = lines.map((line, i) => (i === 0 ? line : line.slice(indent)).trimEnd()).join("\n").trim();

  const wrapped = text.replace(/\\?\n+/g, gap => {
    if (gap === "\n") return " ";
    if (gap === "\\\n") return "\\n";
    return "\\n\\n";
  });

  // Digits outside a marker pair indicate multiplication. Numbers inside can still be emphasized.
  return wrapped.replace(/(?<![\d*])(\*\*|\*)(?![\s*])([^*]+?)(?<!\s)\1(?![\d*])/g, (_, marker, body) => {
    const tag = marker === "**" ? "b" : "i";
    return `{${tag}}${body}{/${tag}}`;
  });
}
