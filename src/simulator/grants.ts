import type { Definition } from "./catalog";
import type { Diagnostic, Entry } from "./index";

export const key = (entry: Entry) => entry.instance ?? entry.id;

export function expand(records: Map<string, Definition>, roots: readonly Entry[], diagnostics: Diagnostic[]) {
  const active = new Map<string, Entry>();
  const sources = new Map<string, Set<string>>();
  const blocked = new Set<string>();
  const supplied = new Map<string, Entry>();
  for (const root of roots) {
    const instance = key(root);
    if (supplied.has(instance)) {
      blocked.add(instance);
      diagnostics.push({ id: root.id, instance, field: "instance", message: "Duplicate instance ID" });
    }
    supplied.set(instance, root);
  }
  for (const root of supplied.values()) {
    const instance = key(root);
    if (blocked.has(instance)) continue;
    const pending = new Map<string, Entry>();
    const parents = new Map<string, Set<string>>();
    function visit(entry: Entry, path: readonly string[]) {
      const { id } = entry;
      const rule = records.get(id);
      const field = path.length ? "grants" : "definition";
      function invalid(message: string) {
        diagnostics.push({ id, instance, field, message });
        blocked.add(instance);
      }
      if (!rule) return invalid("Missing definition: " + [...path, id].join(" → "));
      if (path.includes(id)) return invalid("Cyclic grant: " + [...path, id].join(" → "));
      const owner = key(entry);
      if (pending.has(owner)) return;
      pending.set(owner, entry);
      if (entry.fields?.pIsOn === 0) return;
      for (const grant of rule.grants) {
        if (grant.conditional) {
          invalid("Unsupported conditional grant: " + grant.id);
          continue;
        }
        const unique = records.get(grant.id)?.component === "Feat";
        const child = unique ? grant.id : owner + "/" + grant.id;
        const grants = parents.get(child) ?? new Set<string>();
        grants.add(owner);
        parents.set(child, grants);
        visit({ id: grant.id, instance: child, parent: owner, fields: grant.fields, tags: grant.tags }, [...path, id]);
      }
    }
    visit(root, []);
    if (blocked.has(instance)) continue;
    for (const [id, entry] of pending) active.set(id, supplied.get(id) ?? entry);
    for (const [id, owners] of parents) {
      const all = sources.get(id) ?? new Set<string>();
      for (const owner of owners) all.add(owner);
      sources.set(id, all);
    }
  }
  return { active: [...active.values()], blocked,
    grants: Object.fromEntries([...sources].map(([id, parents]) => [id, [...parents].sort()])) };
}
