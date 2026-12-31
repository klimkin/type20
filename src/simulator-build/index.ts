import { compile, type Input } from "../herolab";
import type { Definition, RulePackage } from "../simulator/catalog";
import { evaluations } from "../simulator/schedule";
import { checkSpellTags, declaredTags, spellVocabulary } from "../simulator/tags";
import { parseXml, type Element } from "./xml";

function fields(nodes: Element[]) {
  return Object.fromEntries(nodes.map(field => {
    const value = field.attr("value");
    return [field.attr("field"), /^-?\d+$/.test(value) ? Number(value) : value];
  }));
}

// Capture possible writes as well as executed writes. A failed predicate
// can skip a whole branch, or the evaluator can reject a later phase.
function destinations(events: string[], procedures: ReadonlyMap<string,string>) {
  const targets = new Set<string>();
  const weaponFilters = new Set<string>();
  const seen = new Set<string>();
  function scan(body: string) {
    if (body.includes("eachpick.field[cOverSplRs].value")) targets.add("cOverSplRs");
    for (const match of body.matchAll(/^\s*(?:hero\.child(?:found)?\[(\w+)\]\.field\[\w+\]\.value|herofield\[(\w+)\]\.value|#skill(?:bonus|innate)\[(\w+)\])\s*[-+*/]?=|#apply(?:bonus|penalty)\[\w+,\s*hero\.child(?:found)?\[(\w+)\]/gm))
      targets.add((match[1] ?? match[2] ?? match[3] ?? match[4])!);
    for (const [,kind,filter,actions] of body.matchAll(/foreach pick in hero from (BaseSkill|BaseWep|BaseAttr)([^\n]*)\n([\s\S]*?)nexteach/g)) {
      if (!/eachpick\.field\[Bonus\]\.value\s*[-+*/]?=|#apply(?:bonus|penalty)\[\w+,\s*eachpick/.test(actions!)) continue;
      if (kind === "BaseWep") weaponFilters.add(/where "([^"]+)"/.exec(filter!)?.[1] ?? "");
      else if (kind === "BaseAttr") for (const id of ["aSTR","aDEX","aCON","aINT","aWIS","aCHA"]) targets.add(id);
      else targets.add(filter!.trim() === 'where "Helper.SkCatKnow"' ? "AllKnow" : "AllSkills");
    }
    for (const [,id] of body.matchAll(/^\s*call (\w+)/gm)) if (id && !seen.has(id)) {
      seen.add(id);
      scan(procedures.get(id) ?? "");
    }
  }
  for (const body of events) scan(body);
  return { targets: [...targets], ...(weaponFilters.size && { weaponFilters: [...weaponFilters] }) };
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
      defaults: { id: thing.attributes.replaces ?? id }, events: [], targets: [], grants: [], tags: [], requirements: [],
    };
    try {
      Object.assign(rule, destinations(thing.all("eval").map(node => node.text), doc.procedures));
      Object.assign(rule.defaults, fields(thing.all("fieldval")));
      rule.tags = thing.all("tag").map(tag => tag.attr("group") + "." + tag.attr("tag"));
      rule.requirements = [...thing.all("prereq"), ...thing.all("exprreq")].map(req => ({
        message: req.attr("message"),
        script: req.tag === "prereq" ? req.one("validate").text : "validif (" + req.text + ")",
      }));
      rule.grants = thing.all("bootstrap").map(grant => ({
        id: grant.attr("thing"),
        ...(grant.all("containerreq").length && { condition: grant.one("containerreq").text }),
        tags: grant.all("autotag").map(tag => tag.attr("group") + "." + tag.attr("tag")),
        fields: fields(grant.all("assignval")),
      }));
      const children = thing.all("child").flatMap(node => node.all("bootstrap").map(row => row.attr("thing")));
      if (children.length) rule.children = children;
      rule.events = evaluations(thing);
    } catch (error) {
      rule.error = String(error);
    }
    definitions.push(rule);
  }
  return { version: 2, revision, definitions, procedures: documents.map(doc => [...doc.procedures]),
    tags: declaredTags(things) };
}

export function buildCatalog(revision: string, ...inputs: Input[]) {
  return prepare(revision, ...inputs.map(input => compile(input)));
}

// Attach the declarative character and casting tables to the compiled records.
// A linked effect must name a definition in this same offline package.
export function buildRulesPackage(tables: Pick<RulePackage, "revision" | "progression" | "spells" | "spellTags" | "powers" | "pools" | "metamagicEffects">,
  ...inputs: Input[]): RulePackage {
  const rules = buildCatalog(tables.revision, ...inputs);
  const ids = new Set(rules.definitions.map(rule => rule.id));
  for (const id of Object.keys(tables.metamagicEffects ?? {}))
    if (!rules.definitions.some(def => def.id === id && def.component === "Metamagic"))
      throw Error("Missing metamagic definition: " + id);
  for (const id of Object.values(tables.progression?.featureRules ?? {}))
    if (!ids.has(id)) throw Error("Missing feature rule: " + id);
  const pools = new Set<string>();
  for (const pool of tables.pools ?? []) {
    if (pool.minimumClassLevel !== undefined && (!pool.class || !Number.isSafeInteger(pool.minimumClassLevel) ||
      pool.minimumClassLevel < 1)) throw Error("Invalid minimum class level for pool: " + pool.id);
    if (!pool.id || pools.has(pool.id) || !Number.isSafeInteger(pool.base ?? 0) ||
      !Number.isSafeInteger(pool.perLevel ?? 0)) throw Error("Invalid or duplicate pool: " + pool.id);
    pools.add(pool.id);
    for (const control of pool.controls)
      if (!ids.has(control.rule) || !Number.isSafeInteger(control.cost) || control.cost < 1)
        throw Error("Invalid control for " + pool.id);
  }
  const vocabulary = spellVocabulary(tables.spellTags);
  for (const [id, spell] of Object.entries(tables.spells ?? {})) {
    checkSpellTags(spell.tags ?? [],vocabulary);
    for (const parts of [spell.components,spell.divineComponents]) {
      for (const gp of [parts?.materialGP,parts?.focusGP])
        if (gp !== undefined && (!Number.isFinite(gp) || gp <= 0)) throw Error("Invalid component value: " + id);
    }
    if (spell.rule && !ids.has(spell.rule)) throw Error(id + " requires " + spell.rule);
    for (const value of [...Object.values(spell.levels), ...Object.values(spell.domains ?? {})])
      if (!Number.isInteger(value) || value < 0 || value > 9) throw Error("Invalid spell level: " + id);
    for (const value of [spell.ticksPerLevel,spell.castingTicks,spell.communalUnit,spell.targetsPerLevel,
      spell.rays?.first,spell.rays?.maximum,spell.rays?.every,spell.rays?.dice,spell.rays?.sides])
      if (value !== undefined && (!Number.isSafeInteger(value) || value < 1)) throw Error("Invalid spell scale: " + id);
    if (spell.communalUnit && !spell.ticksPerLevel) throw Error("Missing communal duration: " + id);
  }
  return { ...tables, ...rules };
}
