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

  // Avoid taking a multiplication sign after a number or a bracketed
  // number for an opening marker. Standalone *3* is still emphasis.
  return wrapped.replace(/(?<![\d*])(?<!\d\))(\*\*|\*)(?![\s*])([^*]+?)(?<!\s)\1(?![\d*])/g, (_, marker, body) => {
    const tag = marker === "**" ? "b" : "i";
    return `{${tag}}${body}{/${tag}}`;
  });
}
