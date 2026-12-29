import { compile, type Input } from "../herolab";
import type { Definition, RulePackage } from "../simulator/catalog";
import { evaluations } from "../simulator/schedule";
import { declaredTags } from "../simulator/tags";
import { parseXml, type Element } from "./xml";

function fields(nodes: Element[]) {
  return Object.fromEntries(nodes.map(field => {
    const value = field.attr("value");
    return [field.attr("field"), /^-?\d+$/.test(value) ? Number(value) : value];
  }));
}

// Each document has its own procedure namespace. Unselected records with
// unsupported schedules must not prevent an unrelated rule from running.
export function prepare(revision: string, ...xml: string[]): RulePackage {
  if (!revision.trim()) throw Error("Missing catalog revision");
  const documents = xml.map(parseXml);
  const definitions: Definition[] = [];
  const things = documents.flatMap(doc => doc.all("thing"));
  for (const [document, doc] of documents.entries()) for (const thing of doc.all("thing")) {
    const id = thing.attr("id");
    const rule: Definition = {
      id, document, name: thing.attributes.name ?? id, component: thing.attributes.compset ?? "",
      defaults: { id: thing.attributes.replaces ?? id }, events: [], grants: [],
    };
    try {
      Object.assign(rule.defaults, fields(thing.all("fieldval")));
      rule.grants = thing.all("bootstrap").map(grant => ({
        id: grant.attr("thing"), conditional: grant.all("containerreq").length > 0,
        tags: grant.all("autotag").map(tag => tag.attr("group") + "." + tag.attr("tag")),
        fields: fields(grant.all("assignval")),
      }));
      rule.events = evaluations(thing);
    } catch (error) {
      rule.error = String(error);
    }
    definitions.push(rule);
  }
  return { version: 1, revision, definitions, procedures: documents.map(doc => [...doc.procedures]),
    tags: declaredTags(things) };
}

export function buildCatalog(revision: string, ...inputs: Input[]) {
  return prepare(revision, ...inputs.map(input => compile(input)));
}
