import { thingId, type NonEmpty } from "./identity";

// Tuples retain Hero Lab's sibling order, repeated fields and script timing directives.
type Empty = Record<string, never>;
type Value = string | number;
type Field = { field: string; value: Value };
type Tag = { group: string; tag: string; name?: string; abbrev?: string };
type Timing = { phase: string; priority?: Value; index?: Value };
type Rule = { message: string; summary?: string };
type Named = { id: string; name: string; compset: string };
type Menu = { field: string; maxvisible?: Value };
type Position = readonly ["position", Empty, string];
export type Bootstrap = readonly ["bootstrap", { thing: string }, ...(
  | readonly ["containerreq", Timing, string]
  | readonly ["autotag", Tag]
  | readonly ["assignval", Field]
)[]];
type Dependency = readonly ["before" | "after", { name: string }];

export type ThingPart =
  | readonly ["fieldval", Field]
  | readonly ["arrayval", Field & { index: Value }]
  | readonly ["usesource", { source: string; parent?: string; name?: string }]
  | readonly ["tag", Tag]
  | Bootstrap
  | readonly ["eval", Timing, string, ...Dependency[]]
  | readonly ["evalrule", Timing & Rule, string, ...Dependency[]]
  | readonly ["exprreq", Rule, string]
  | readonly ["prereq", Rule, readonly ["validate", Empty, string]]
  | readonly ["minion", { id: string }, ...(readonly ["tag", Tag] | Bootstrap)[]]
  | readonly ["child", { entity: string }, ...Bootstrap[]];

export type Thing = readonly ["thing", Named & {
  description?: string; summary?: string; replaces?: string; uniqueness?: string; stacking?: "merge"; xactspecial?: Value;
}, ...ThingPart[]];

type Control =
  | readonly ["table_fixed", { component:string; showtemplate:string; scrollable:"no" }, readonly ["list", Empty, string]]
  | readonly ["action", { action: "info" }]
  | readonly ["action", { action: "trigger"; buttontext: string; confirm?: string },
    readonly ["trigger", Empty, string]]
  | readonly ["checkbox", { field: string; message: string }]
  | readonly ["edit", { field: string; maxlength?: Value; placeholdertext?: string }]
  | readonly ["label", { text?: string; istitle?: string }, (readonly ["labeltext", Empty, string])?]
  | readonly ["menu_literal", Menu, ...(readonly ["choice", { display: string; value: Value }])[]]
  | readonly ["menu_things", Menu & { component: string; defthing?: string; usepicks?: string },
      (readonly ["candidate", Empty, string])?]
  | readonly ["incrementer", { field: string }];
export type Portal = readonly ["portal", { id: string; style: string; showinvalid?: string }, Control,
  (readonly ["mouseinfo", Empty])?];
type Ref = readonly ["portalref", { portal: string; taborder?: Value }]
  | readonly ["templateref", { template: string; dynamic?: string; thing?: string; reference?: string; taborder?: Value }];

export type DataEntry =
  | readonly ["fileinfo", Empty, readonly ["info_author", Empty, string]]
  | readonly ["procedure", { id: string; context?: string; scripttype?: string }, string]
  | Thing
  | Portal
  | readonly ["template", Named, ...Portal[], Position]
  | readonly ["layout", { id: string }, ...Ref[], Position]
  | readonly ["panel", { id: string; name: string; entity: string },
      ...(readonly ["layoutref", { layout: string }])[], Position];

export type Entity = readonly ["entity", { id: string; form: string; thingbuytemplate?: string }, ...Bootstrap[]];
export function dataFile<const T extends readonly DataEntry[]>(name: string, entries: NonEmpty<T> | ((revision: string) => NonEmpty<T>),
  entities: readonly Entity[] = []) {
  return { kind: "data", source: { name }, entries, entities } as const;
}
export function structureFile<const T extends readonly Entity[]>(name: string, entries: NonEmpty<T>) {
  return { kind: "structure", source: { name }, entries } as const;
}

function xmlText(value: string) {
  // XML 1.0 permits tab, LF and CR, but no other C0 controls or lone surrogates.
  if (/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(value))
    throw Error("Invalid XML character in Hero Lab document");
  return value;
}

const escapeXml = (s: string) =>
  xmlText(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")
    .replaceAll("\r", "&#13;").replaceAll("\n", "&#10;").replaceAll("\t", "&#9;");

type Element = readonly [string, Record<string, Value>, ...(Element | string | undefined)[]];
function render([tag, attrs, ...parts]: Element, indent: string, multiline = false): string {
  if (!/^[a-z_]+$/.test(tag)) throw new Error(`Invalid element: ${tag}`);
  if (tag === "thing") {
    thingId(String(attrs.id ?? ""));
    if (attrs.replaces !== undefined) thingId(String(attrs.replaces));
  }
  if (tag === "bootstrap") {
    if (typeof attrs.thing !== "string") throw Error("Expected a record ID for bootstrap.thing");
    thingId(attrs.thing);
  }
  let start = indent + "<" + tag;
  for (const [key, value] of Object.entries(attrs)) {
    if (!/^[a-z]+$/.test(key)) throw new Error(`Invalid attribute: ${key}`);
    if (typeof value !== "string" && !Number.isFinite(value)) throw Error(`Invalid value for ${tag}.${key}`);
    start += ` ${key}="${escapeXml(String(value))}"`;
  }
  if (!parts.length) return start + "/>";
  const content = parts.map((part, index) => {
    if (typeof part === "string" && multiline && tag === "containerreq") return escapeXml(part);
    if (typeof part === "string" && multiline && tag === "eval") part = "\n"+part+"\n";
    if (typeof part === "string") return "<![CDATA[" + xmlText(part).replaceAll("]]>", "]]]]><![CDATA[>") + "]]>";
    if (!part) throw new Error(`Missing child of ${tag}`);
    if (typeof parts[index - 1] === "string") return render(part, "");
    return "\n" + render(part, indent + "  ",multiline);
  });
  const end = typeof parts.at(-1) === "string" ? "" : "\n" + indent;
  return start + ">" + content.join("") + end + "</" + tag + ">";
}

export function reserve(ids: Set<string>, tag: string, id: string) {
  const key = tag + ":" + id.toLowerCase();
  if (ids.has(key)) throw new Error(`Duplicate ${tag}: ${id}`);
  ids.add(key);
}

// Markers may be shared across definitions, but selectors must stay unique.
export function reserveShared(ids: Set<string>, tag: string, id: string) {
  const shared = "shared:" + tag + ":" + id.toLowerCase();
  if (ids.has(shared)) return;
  reserve(ids, tag, id);
  ids.add(shared);
}

export function renderEntries(entries: readonly (DataEntry | Entity)[], ids: Set<string>,multiline = new Set<DataEntry | Entity>()) {
  if (!entries.length) throw new Error("Empty Hero Lab document");
  return entries.map(entry => {
    const [tag, attrs] = entry;
    if ("id" in attrs) reserve(ids, tag, attrs.id);
    return render(entry, "  ",multiline.has(entry));
  }).join("\n");
}
