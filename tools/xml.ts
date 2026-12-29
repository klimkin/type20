import { readFileSync } from "node:fs";
import { Element, parseXml } from "../src/simulator-build/xml";
export { Element, parseXml };

// For structural inspection, a complete parameterless pick evaluation
// can be read at its call site. Preserve external and parameterized calls.
export function expandEvaluations(document: Element,keep = new Set<string>()) {
  const picks = new Map(document.all("procedure").filter(p =>
    p.attributes.context === "pick" && !keep.has(p.attr("id"))).map(p => [p.attr("id"),p]));
  const expanded = new Set<Element>();
  for (const thing of document.all("thing")) for (const evaluation of thing.all("eval")) {
    const id = /^call (\w+)$/.exec(evaluation.text.trim())?.[1];
    const body = id && picks.get(id);
    if (!body) continue;
    evaluation.text = body.text;
    expanded.add(body);
  }
  for (const entry of expanded) document.children.splice(document.children.indexOf(entry),1);
}

export function readXml(path: string) {
  const bytes = readFileSync(path);
  const encoding = /^<\?xml[^>]*encoding=["']([^"']+)/i.exec(bytes.subarray(0,128).toString())?.[1];
  const xml = encoding?.toUpperCase() === "ISO-8859-1" ? bytes.toString("latin1")
    : new TextDecoder(encoding, { fatal: true }).decode(bytes);
  return parseXml(xml);
}

const unordered = new Set(["tag", "fieldval", "arrayval"]);
function ordered(node: Element, catalog: boolean) {
  if (!catalog || node.tag !== "thing") return node.children;
  const key = (e: Element) => JSON.stringify([e.tag,Object.entries(e.attributes).sort(([a], [b]) => a.localeCompare(b))]);
  const initializers = node.children.filter(e => unordered.has(e.tag));
  return initializers.sort((a,b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)
    .concat(node.children.filter(e => !unordered.has(e.tag)));
}

export function compareXml(a: Element, b: Element, path: string, catalog = false) {
  const here = path + "/" + (a.attributes.id ?? a.tag);
  if (a.tag !== b.tag) throw Error(`${here}: expected ${a.tag}, got ${b.tag}`);
  for (const key of new Set([...Object.keys(a.attributes),...Object.keys(b.attributes)])) {
    if (a.attributes[key] !== b.attributes[key])
      throw Error(`${here}: ${key} differs on ${a.attributes.field ?? a.tag} (${a.attributes[key]} vs ${b.attributes[key]})`);
  }
  const lines = (s: string) => catalog
    ? s.split("\n").map(line => line.trim()).filter(line => line && !line.startsWith("~"))
    : [s.trim() ? s : ""];
  const left = lines(a.text), right = lines(b.text);
  for (let i = 0; i < Math.max(left.length,right.length); i++) {
    if (left[i] !== right[i]) throw Error(`${here} statement ${i+1}: ${left[i]} vs ${right[i]}`);
  }
  if (a.children.length !== b.children.length)
    throw Error(`${here} child count: ${a.children.length} vs ${b.children.length}`);
  const children = ordered(b,catalog);
  ordered(a,catalog).forEach((child,i) => compareXml(child,children[i]!,`${here}[${i}]`,catalog));
}
