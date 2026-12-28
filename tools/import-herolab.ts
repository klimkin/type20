import { paths } from "./arguments";
import { parse } from "node:path";
import { readXml, type Element } from "./xml";

function entry(node: Element): unknown[] {
  return [node.tag,node.attributes,...(node.text.trim() ? [node.text] : []),...node.children.map(entry)];
}

export function importModule(path: string) {
  const root = readXml(path);
  const signature = root.attr("signature");
  const factory = signature === "Hero Lab Data" ? "dataFile" : signature === "Hero Lab Structure" ? "structureFile" : undefined;
  if (!factory || Object.keys(root.attributes).length !== 1 || root.text.trim()) throw Error("Expected a Hero Lab document");
  const entries = JSON.stringify(root.children.map(entry),null,2);
  return `import { ${factory} } from "type20/herolab";\n\nexport default ${factory}(${JSON.stringify(parse(path).name)}, ${entries});\n`;
}

if (import.meta.main) {
  const [file] = paths("Supply a .user or .aug path");
  process.stdout.write(importModule(file!));
}
