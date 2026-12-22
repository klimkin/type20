import { dataFile, type Bootstrap, type DataEntry, type Entity, type Thing, type ThingPart } from "./document";
import type { Feature, NativeRecord } from "../adjustment";

export type Publication = { source: string; name?: string; parent?: string };
export type Identity = {
  id: string; name: string; description?: string; summary?: string; replaces?: string;
  sources?: readonly Publication[];
};
export type Link = string | NativeRecord | Feature;
type Value = number | string;
type Fields = Readonly<Record<string, Value | undefined>>;
type Tag = { group: string; tag: string; name?: string; abbrev?: string };
type Phase = "First" | "PreLevel" | "PostLevel" | "PostAttr" | "Final" | "Render" | "Validation";
type Timing = { phase: Phase; priority?: number; index?: number };
type Grant = {
  id: string; tags?: readonly Tag[]; values?: Fields;
  condition?: { timing: Timing; test: string };
};
export type CatalogRecord = {
  identity: Identity; component: string;
  uniqueness?: "unique" | "useronce"; transaction?: number;
  fields?: Fields; tables?: Record<string, Record<number, number>>;
  tags?: readonly Tag[]; grants?: readonly Grant[]; scripts?: readonly ThingPart[];
  editor?: { entity: Entity; controls: readonly DataEntry[] };
};

export function key(id: string) {
  if (!/^[A-Za-z][A-Za-z0-9_]{0,19}$/.test(id)) throw Error("Invalid record ID: " + id);
  return id;
}

export function tag(group: string, tag: Value, name?: string, abbrev = name): Tag {
  if (!/^\w{1,20}$/.test(String(tag))) throw Error("Invalid tag: " + tag);
  return { group: key(group), tag: String(tag), ...(name === undefined ? {} : { name, abbrev: abbrev ?? name }) };
}

export function link(target: Link, tags: readonly Tag[] = [], values: Fields = {}): Grant {
  if (typeof target === "string") return { id: key(target), tags, values };
  if (target.kind === "grant" && target.special) throw Error("Expected an existing ability");
  const properties = target.kind === "grant" ? target.properties : {};
  return { id: key(target.id), values, tags: [
    ...Object.entries(properties ?? {}).map(([k,v]) => tag(k,v)), ...tags,
  ] };
}

export function evaluate(timing: Timing, body: string, before?: string): ThingPart {
  return ["eval", timing, body, ...(before ? [["before", { name: before }] as const] : [])];
}

function fields(values: Fields = {}) {
  return Object.entries(values).flatMap(([field,value]) => value === undefined ? [] : [{ field: key(field), value }]);
}

function bootstrap({ id, condition, tags, values }: Grant): Bootstrap {
  return ["bootstrap", { thing: key(id) },
    ...(condition ? [["containerreq", condition.timing, condition.test] as const] : []),
    ...(tags ?? []).map(t => ["autotag", t] as const),
    ...fields(values).map(v => ["assignval", v] as const)];
}

function thing(r: CatalogRecord): Thing {
  const { id, name, description, summary, replaces, sources } = r.identity;
  if (!name.trim()) throw Error("Missing record name");
  return ["thing", { id: key(id), name, compset: key(r.component),
    ...(description !== undefined && { description }), ...(summary !== undefined && { summary }),
    ...(replaces !== undefined && { replaces: key(replaces) }),
    ...(r.uniqueness && { uniqueness: r.uniqueness }),
    ...(r.transaction !== undefined && { xactspecial: r.transaction }) },
    ...fields(r.fields).map(f => ["fieldval", f] as const),
    ...Object.entries(r.tables ?? {}).flatMap(([field, entries]) => Object.entries(entries).map(([index,value]) =>
      ["arrayval", { field: key(field), index, value }] as const)),
    ...(sources ?? []).map(s => ["usesource", s] as const),
    ...(r.tags ?? []).map(t => ["tag", t] as const),
    ...(r.grants ?? []).map(bootstrap), ...(r.scripts ?? []),
    ...(r.editor ? [["child", { entity: r.editor.entity[1].id }] as const] : []),
  ];
}

export function catalog({ name, author, records, procedures = [] }: {
  name: string; author?: string; records: readonly CatalogRecord[];
  procedures?: readonly Extract<DataEntry, readonly ["procedure", ...unknown[]]>[];
}) {
  if (!records.length) throw Error("Empty catalog");
  const editors = records.flatMap(r => r.editor ?? []);
  const controls = editors.flatMap(editor => editor.controls);
  return dataFile(name, [
    ...(author ? [["fileinfo", {}, ["info_author", {}, author]] as const] : []),
    ...procedures, ...records.map(thing),
    ...["portal", "template", "layout", "panel"].flatMap(kind => controls.filter(c => c[0] === kind)),
  ], editors.map(e => e.entity));
}
