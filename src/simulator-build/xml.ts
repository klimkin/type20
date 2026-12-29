import { SaxesParser } from "saxes";

export class Element {
  text = "";
  readonly children: Element[] = [];
  readonly #document: Element;
  constructor(readonly tag: string, readonly attributes: Record<string,string>, document?: Element) {
    this.#document = document ?? this;
  }

  get procedures() {
    return new Map(this.#document.all("procedure").map(p => [p.attr("id"),p.text]));
  }

  attr(key: string) {
    const value = this.attributes[key];
    if (value === undefined) throw Error(`Missing ${key} on <${this.tag}>`);
    return value;
  }
  all(tag: string) { return this.children.filter(node => node.tag === tag); }
  one(tag: string, where: Record<string,string> = {}) {
    const nodes = this.all(tag).filter(node => Object.entries(where).every(([k,v]) => node.attributes[k] === v));
    if (nodes.length !== 1) throw Error(`Expected one ${tag} ${JSON.stringify(where)}, got ${nodes.length}`);
    return nodes[0]!;
  }
  *walk(): Generator<Element> {
    yield this;
    for (const child of this.children) yield* child.walk();
  }
}

export function parseXml(xml: string) {
  const parser = new SaxesParser({ xmlns: false });
  const root = new Element("", {});
  const stack = [root];
  parser.on("opentag", ({name,attributes}) => {
    const node = new Element(name,attributes,stack[1]);
    stack.at(-1)!.children.push(node);
    stack.push(node);
  });
  const append = (text: string) => {
    const node = stack.at(-1)!;
    if (!node.children.length) node.text += text;
    else if (text.trim()) throw Error("Unexpected mixed content after " + node.children.at(-1)!.tag);
  };
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", () => { stack.pop(); });
  parser.write(xml).close();
  return root.one("document");
}
