import { checkDictionary, checkObject, checkShape, describeInput, withRuleContext, type OptionShape, ruleLabel, thingId } from "./identity";
import { compileForm, type Form } from "./form";
import { dataFile, type Bootstrap, type Thing } from "./document";
import { key, type Filter, read, Scope } from "./expressions";
import { checkSchedule, compilePrograms, compileProcedure, type Program } from "./program";
import type { Procedure } from "./effects";
import type { Feature, NativeRecord } from "./references";

// Some installed records can be referenced by ID without a query component.
export type NamedRef<K extends string> = Readonly<{ kind: "reference"; recordType: K; id: string; name: string }>;
export type RecordRef<K extends string = string> = string | NativeRecord<K> | NamedRef<K>;
// Grants can carry a range or rating. Reading just their ID would silently
// discard that information in replacements, predicates and lookups.
export function isRecordRef(ref: unknown): ref is RecordRef {
  return typeof ref === "string" || !!ref && typeof ref === "object" && "kind" in ref &&
    (ref.kind === "definition" || ref.kind === "reference");
}

export function recordId(ref: RecordRef | CatalogRecord) {
  if (ref && typeof ref === "object" && "identity" in ref) return ref.identity.id;
  if (!isRecordRef(ref)) throw Error("Expected a record reference");
  return typeof ref === "string" ? ref : ref.id;
}

export function recordName(ref: RecordRef | CatalogRecord) {
  if (typeof ref === "string") return undefined;
  if ("identity" in ref) return ref.identity.name;
  return ref.kind === "reference" ? ref.name : ref.displayName;
}

export type Publication = { source: string; name?: string; parent?: string };
export type RecordIdentity<Replacement extends RecordRef = RecordRef> = {
  id: string; name: string; description?: string; summary?: string; replaces?: Replacement;
  sources?: readonly Publication[]; editor?: Form; programs?: readonly Program[];
};
// Keep runtime validation and projection exhaustive when RecordIdentity grows.
export const identityShape = {
  id: "string", name: "string", description: "string?", summary: "string?", replaces: "value?",
  sources: "array?", editor: "value?", programs: "array?",
} satisfies OptionShape<RecordIdentity>;
export const identityKeys = Object.freeze(Object.keys(identityShape) as (keyof RecordIdentity)[]);

export type Link<K extends string = string> = RecordRef<K> | Feature<K>;
type Value = number | string;
type Fields = Readonly<Record<string, Value | undefined>>;
type Tag = { group: string; tag: string; name?: string; abbrev?: string };
type Grant<Owner extends string = string> = {
  requiresOwner?: { component: Owner; label: string };
  // A reference must be lowered before entering a record's bootstrap list.
  kind?: never;
  id: string; tags?: readonly Tag[]; values?: Fields;
  condition?: { stage: import("./program").Schedule; test: Filter };
};
export type CatalogRecord<C extends string = string> = {
  analysis?: { readonly conflicts: ReadonlySet<string> };
  identity: RecordIdentity; component: C;
  uniqueness?: "unique" | "useronce"; stacking?: "merge"; transaction?: number;
  fields?: Fields; tables?: Record<string, Record<number, number>>;
  tags?: readonly Tag[]; grants?: readonly Grant<C>[]; programs?: readonly Program[];
  editor?: Form;
  companion?: CatalogRecord;
  validateCatalog?: (records: readonly CatalogRecord[]) => void;
};

export function tag(group: string, tag: Value, name?: string, abbrev = name): Tag {
  if (typeof tag !== "string" && !Number.isSafeInteger(tag)) throw Error("Invalid tag for " + group);
  if (!/^\w{1,20}$/.test(String(tag))) throw Error("Invalid tag: " + tag);
  return { group: key(group), tag: String(tag), ...(name === undefined ? {} : { name, abbrev: abbrev ?? name }) };
}

export function link(id: string, tags: readonly Tag[] = [], values: Fields = {}): Grant<never> {
  return { id: thingId(id), tags, values };
}

function fields(owner: string, values: Fields = {}) {
  checkDictionary(values, owner + " fields");
  return Object.entries(values).flatMap(([field, value]) => {
    if (value === undefined) return [];
    if (typeof value !== "string" && !Number.isFinite(value))
      throw Error(owner + " — Expected text or a finite number for field " + field + ", received " + describeInput(value));
    return [{ field: key(field), value }];
  });
}

function tables(owner: string, values: NonNullable<CatalogRecord["tables"]> = {}) {
  checkDictionary(values, owner + " tables");
  return Object.entries(values).flatMap(([field, entries]) => {
    checkDictionary(entries, owner + " table " + field);
    return Object.entries(entries).map(([index, value]) => {
      if (!Number.isSafeInteger(+index) || +index < 0 || String(+index) !== index || !Number.isFinite(value))
        throw Error(owner + " — Expected a nonnegative integer index and finite number for " + field + "[" + index + "], received " + describeInput(value));
      return ["arrayval", { field: key(field), index, value }] as const;
    });
  });
}

function bootstrap(grant: Grant, owner: string): Bootstrap {
  if (!grant || typeof grant !== "object" || "kind" in grant)
    throw Error("Expected a compiled grant. Use an innate helper for a creature grant.");
  if (grant.requiresOwner !== undefined && grant.requiresOwner.component !== owner)
    throw Error("Grant " + grant.id + " requires " + grant.requiresOwner.label);
  const { id, condition, tags, values } = grant;
  if (condition) checkSchedule(condition.stage);
  return ["bootstrap", { thing: thingId(id) },
    ...(condition ? [["containerreq", condition.stage, read(condition.test,new Scope())] as const] : []),
    ...(tags ?? []).map(t => ["autotag", t] as const),
    ...fields(id, values).map(v => ["assignval", v] as const)];
}

// An ID may be reused with different parameters or at different levels.
// Compare the actual attachments. The implicit prerequisite waiver on a
// feat is permission to grant it, not a different benefit.
export function checkGrantList(grants: readonly Bootstrap[], inherited?: ReadonlySet<string>) {
  const seen = new Set(inherited);
  for (const [, { thing }, ...parts] of grants) {
    const parameters = parts.flatMap(part => {
      if (part[0] === "autotag" && part[1].group === "thing" && part[1].tag === "skipprereq") return [];
      return [JSON.stringify(part)];
    });
    const key = JSON.stringify([thing.toLowerCase(), parameters.sort()]);
    if (seen.has(key)) throw Error("Duplicate grant of " + thing + ". List the same benefit only once.");
    seen.add(key);
  }
  return seen;
}

export function checkIdentity(identity: RecordIdentity) {
  checkObject(identity, "Record identity");
  const { id, name, replaces } = identity;
  if (typeof name !== "string" || !name.trim()) throw Error("Missing record name");
  if (Object.hasOwn(identity, "replaces") && replaces == null)
    throw Error(ruleLabel(id, name) + " — Missing replacement target. Check the reference or omit replaces to create a new record.");
  if (replaces !== undefined && !isRecordRef(replaces))
    throw Error(ruleLabel(id, name) + " — Expected a replacement reference. Use catalogRef for an authored record.");
}

function thing(r: CatalogRecord,editor?: ReturnType<typeof compileForm>): Thing {
  return withRuleContext<Thing>(ruleLabel(r.identity.id, r.identity.name), () => {
    checkIdentity(r.identity);
    const { id, name, description, summary, replaces, sources } = r.identity;
    checkShape({ tags: r.tags }, { tags: "array?" }, "Record tags");
    for (const [index, value] of (r.tags ?? []).entries()) {
      const context = "tags[" + index + "]";
      checkShape(value, { group: "string", tag: "string", name: "string?", abbrev: "string?" }, context);
      withRuleContext(context, () => tag(value.group, value.tag, value.name, value.abbrev));
    }
    for (const source of sources ?? []) checkShape(source, { source: "string", name: "string?", parent: "string?" }, ruleLabel(id, name) + " source");
    // Hero Lab requires evaluations before validation and prerequisites.
    const order = { run: 0, validate: 1, require: 2, prerequisite: 3 };
    const programs = [...r.programs ?? [], ...r.identity.programs ?? []].sort((a,b) => order[a.kind] - order[b.kind]);
    const grants = (r.grants ?? []).map(g => bootstrap(g, r.component));
    checkGrantList(grants);
    return ["thing", { id: thingId(id), name, compset: key(r.component),
      ...(description !== undefined && { description }), ...(summary !== undefined && { summary }),
      ...(replaces !== undefined && { replaces: thingId(recordId(replaces)) }),
      ...(r.uniqueness && { uniqueness: r.uniqueness }),
      ...(r.stacking && { stacking: r.stacking }),
      ...(r.transaction !== undefined && { xactspecial: r.transaction }) },
      ...fields(ruleLabel(id, name), r.fields).map(f => ["fieldval", f] as const),
      ...tables(ruleLabel(id, name), r.tables),
      ...(sources ?? []).map(s => ["usesource", s] as const),
      ...(r.tags ?? []).map(t => ["tag", t] as const),
      ...grants, ...compilePrograms(programs),
      ...(editor ? [["child", { entity: editor.entity[1].id }] as const] : []),
    ];
  });
}

type CatalogProcedure = Procedure & { shared?: string };

export function sharedProcedure(definition: Procedure, description = "procedure"): CatalogProcedure {
  return { ...definition, shared: description };
}

function compileProcedures(procedures: readonly CatalogProcedure[]) {
  const shared = new Map<string,ReturnType<typeof compileProcedure>>();
  return procedures.flatMap(definition => {
    const entry = compileProcedure(definition);
    if (definition.shared === undefined) return [entry];
    const id = definition.id.toLowerCase();
    const previous = shared.get(id);
    if (!previous) {
      shared.set(id,entry);
      return [entry];
    }
    if (previous[1].scripttype !== entry[1].scripttype || previous[2] !== entry[2])
      throw Error(`Conflicting ${definition.shared}: ${definition.id}`);
    return [];
  });
}

export function catalog({ name, author, records, procedures = [] }: {
  name: string; author?: string; records: readonly CatalogRecord[];
  procedures?: readonly CatalogProcedure[];
}) {
  if (!records.length) throw Error("Empty catalog");
  records = records.flatMap(r => r.companion ? [r, r.companion] : [r]);
  for (const record of records) record.validateCatalog?.(records);
  const forms = records.map(r => {
    if (r.editor && r.identity.editor) throw Error("Conflicting record editors: "+r.identity.id);
    const form = r.editor ?? r.identity.editor;
    return form && compileForm(form,r.component);
  });
  const editors = forms.flatMap(form => form ?? []);
  const controls = editors.flatMap(editor => editor.controls);
  const file = dataFile(name, [
    ...(author ? [["fileinfo", {}, ["info_author", {}, author]] as const] : []),
    ...compileProcedures(procedures), ...records.map((r,i) => thing(r,forms[i])),
    ...["portal", "template", "layout", "panel"].flatMap(kind => controls.filter(c => c[0] === kind)),
  ], editors.map(e => e.entity));
  return { ...file, records };
}

// Keep a known kind required so an external ID cannot pass as a typed grant.
type Granted<T> = T extends { recordType: infer K extends string }
  ? Feature<K> & { readonly recordType: K } : Feature<never>;
export function asFeature<T extends RecordRef>(target: T): Granted<T>;
export function asFeature(target: RecordRef): Feature {
  if (typeof target === "string") return { kind: "grant", id: target };
  if (target?.kind !== "definition" && target?.kind !== "reference") throw Error("Expected a record to grant");
  return { kind: "grant", id: target.id, recordType: target.recordType };
}
