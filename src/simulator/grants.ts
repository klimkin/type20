import type { Definition } from "./catalog";
import type { Diagnostic, Entry } from "./index";
import { checkTag } from "./tags";

export function granted(requirement: string, tags: readonly string[], known?: readonly string[]) {
  const options = requirement.split("|").map(term => {
    const tag = /^hero#((?:Custom|Classes)\.\w+)$/.exec(term.trim());
    if (!tag) throw Error("Unsupported grant condition: " + requirement);
    checkTag(tag[1]!, known);
    return tag[1]!;
  });
  return options.some(tag => tags.includes(tag));
}

export const key = (entry: Entry) => entry.instance ?? entry.id;

export function expand(records: Map<string, Definition>, roots: readonly Entry[], diagnostics: Diagnostic[],
  classes?: Readonly<Record<string, number>>, excluded = new Set<string>(), classic = false, includeMechanics = true,
  externalFeats?: ReadonlyMap<string,string>) {
  const tags = Object.entries(classes ?? {}).filter(([, count]) => count > 0).map(([id]) => "Classes." + id);
  const active = new Map<string, Entry>();
  const sources = new Map<string, Set<string>>();
  const blocked = new Set(excluded);
  const feats = new Map<string, string>();
  const duplicates = new Set<Entry>();
  // Preserve every path before validation, including siblings of a bad
  // reference and distinct definitions that collide on the same key.
  const attempted = new Set<Entry>();
  const missing = new Map<Entry,Entry>();
  const supplied = new Map<string, Entry>();
  const mechanics = classes && includeMechanics ? [...records.values()].filter(rule => rule.component === "Mechanics")
    .map(({ id }) => ({ id })) : [];
  const candidates = [...roots, ...mechanics];
  for (const root of candidates) {
    const instance = key(root);
    if (records.get(root.id)?.component === "Feat") {
      const previous = feats.get(root.id);
      if (!classic && previous !== undefined && previous !== instance) {
        blocked.add(instance);
        duplicates.add(root);
        diagnostics.push({ id: root.id, instance, field: "instance", message: "Duplicate feat" });
      } else feats.set(root.id, instance);
    }
    if (supplied.has(instance)) {
      blocked.add(instance);
      diagnostics.push({ id: root.id, instance, field: "instance", message: "Duplicate instance ID" });
    }
    supplied.set(instance, root);
  }
  for (const root of candidates) {
    const instance = key(root);
    // A rejected duplicate never grants a second copy of its subtree.
    // Keep the root so distinct menu choices can still be diagnosed.
    if (duplicates.has(root)) {
      attempted.add(root);
      continue;
    }
    const pending = new Map<string, Entry>();
    const parents = new Map<string, Set<string>>();
    function visit(entry: Entry, path: readonly string[]) {
      attempted.add(entry);
      const { id } = entry;
      const rule = records.get(id);
      const field = path.length ? "grants" : "definition";
      function invalid(message: string) {
        diagnostics.push({ id, instance, field, message });
        blocked.add(instance);
      }
      if (!rule) {
        missing.set(entry,root);
        return invalid("Missing definition: " + [...path, id].join(" → "));
      }
      if (path.includes(id)) return invalid("Cyclic grant: " + [...path, id].join(" → "));
      const owner = key(entry);
      if (blocked.has(owner) && path.length) return invalid("Unavailable grant: " + owner);
      if (path.length && supplied.has(owner) && supplied.get(owner)!.id !== id) return invalid("Conflicting instance: " + owner);
      if (pending.has(owner)) return;
      pending.set(owner, entry);
      if (entry.fields?.pIsOn === 0) return;
      for (const [index, grant] of rule.grants.entries()) {
        if (grant.condition !== undefined && grant.condition !== "fieldval:pIsOn <> 0") {
          try {
            if (!classes && grant.condition.includes("hero#Classes.")) throw Error("Missing class membership");
            if (!granted(grant.condition, tags)) continue;
          } catch (error) {
            invalid(String(error));
            continue;
          }
        }
        const unique = records.get(grant.id)?.component === "Feat";
        // Advancement expands owners separately to distinguish learned
        // feats from item access. They still share the sheet's child IDs.
        const selected = feats.get(grant.id) ?? externalFeats?.get(grant.id);
        const repeated = rule.grants.some((other, i) => i !== index && other.id === grant.id);
        const child = unique && !classic
          ? selected ?? grant.id : owner + "/" + grant.id + (repeated ? "/" + (index + 1) : "");
        const grants = parents.get(child) ?? new Set<string>();
        grants.add(owner);
        parents.set(child, grants);
        visit({ id: grant.id, instance: child, parent: owner, fields: grant.fields, tags: grant.tags }, [...path, id]);
      }
    }
    visit(root, []);
    if (blocked.has(instance)) continue;
    for (const [id, entry] of pending) {
      const previous = active.get(id);
      if (!previous || (entry.parent ?? "") < (previous.parent ?? "")) active.set(id, supplied.get(id) ?? entry);
    }
    for (const [id, owners] of parents) {
      const all = sources.get(id) ?? new Set<string>();
      for (const owner of owners) all.add(owner);
      sources.set(id, all);
    }
  }
  return { active: [...active.values()], attempted, blocked, missing,
    grants: Object.fromEntries([...sources].map(([id, parents]) => [id, [...parents].sort()])) };
}

// A physical item can confer a feat the character already has. Preserve
// each item's charge account and any real instance collisions. Prefer an
// explicit feat pick, then a stable item ID independent of inventory order.
export function shareWornFeats(records: Map<string,Definition>, roots: Entry[], worn: Set<Entry>,
  sharing?: { controls: Map<string,string>; imports: Map<string,string>; diagnostics: Diagnostic[] }) {
  if (!worn.size) return roots;
  const owners = new Map<string,Entry>();
  const instances = new Set<string>();
  const collisions = new Set<string>();
  const disabled = (entry:Entry) => entry.tags?.includes("Helper.FtDisable") || entry.fields?.pIsOn === 0;
  for (const entry of roots) {
    const instance = key(entry);
    if (instances.has(instance)) collisions.add(instance);
    instances.add(instance);
    if (records.get(entry.id)?.component !== "Feat" || disabled(entry)) continue;
    const other = owners.get(entry.id);
    if (!other || (worn.has(other) && (!worn.has(entry) || instance < key(other)))) owners.set(entry.id,entry);
  }
  return roots.filter(entry => {
    const owner = owners.get(entry.id);
    if (!owner || owner === entry || collisions.has(key(entry))) return true;
    if (worn.has(owner) && disabled(entry)) return false;
    if (!worn.has(entry)) return true;
    // Charges belong to the item. A customized pick can still have a
    // different effect, so it cannot stand in for the item in an import.
    sharing?.controls.set(key(entry),key(owner));
    const custom = owner.menus?.length || owner.tags?.length || Object.entries(owner.fields ?? {})
      .some(([name,value]) => value !== 1 || (name !== "gIsEquip" && name !== "pIsOn"));
    if (custom) sharing?.diagnostics.push({ id:entry.id,instance:key(entry),field:"instance",message:"Duplicate feat" });
    else sharing?.imports.set(key(entry),key(owner));
    return false;
  });
}

// Follow actual grant edges. An arbitrary instance ID containing a slash
// need not be a grant. Unique child feats already have their own identity.
export function grantAliases(records: Map<string,Definition>, active: readonly Entry[], roots: readonly Entry[],
  aliases: Map<string,string>) {
  if (!aliases.size) return;
  const instances = new Set([...roots,...active].map(key));
  const children = new Map<string,string[]>();
  for (const entry of active) {
    if (!entry.parent || !key(entry).startsWith(entry.parent + "/") || records.get(entry.id)?.component === "Feat") continue;
    const ids = children.get(entry.parent) ?? [];
    ids.push(key(entry));
    children.set(entry.parent,ids);
  }
  for (const [alias,owner] of aliases) for (const child of children.get(owner) ?? []) {
    const path = alias + child.slice(owner.length);
    if (!instances.has(path)) aliases.set(path,child);
  }
}
