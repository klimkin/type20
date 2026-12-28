import type { Adjustment, AdjustmentFeature } from "../adjustment";
import { checkDictionary, describeInput, thingId, withRuleContext } from "../compiler/identity";
import { link, tag, type Link } from "../compiler/records";
import { identifier, requireLinkKind, reference, type CatalogOf } from "./validation";

const benefits = ["ability", "classAbility", "feat", "language"] as const;
const creatureTraits = [...benefits, "subtype"] as const;
const equipment = [...benefits, "resource"] as const;
const withWeapons = [...equipment, "weapon"] as const;

// A link's destination determines which records can be bootstrapped there.
// Keep these names until validation, before lowering the target to an ID.
const kinds = {
  ability: ["ability"],
  spell: ["spell"],
  innate: [...creatureTraits, "weapon"],
  advancement: [...creatureTraits, "animalTrick"],
  adjustment: withWeapons,
  progression: ["language"],
  record: [...withWeapons, "gear", "spell"],
  equipment,
} as const;
type Destination = keyof typeof kinds;
export type GrantKind<D extends Destination> = (typeof kinds)[D][number];
export type GrantTarget<D extends Destination> = D extends "progression"
  ? Link<GrantKind<D>> & { readonly recordType: GrantKind<D> } : Link<GrantKind<D>> | CatalogOf<GrantKind<D>>;

function checkedGrant(destination: Destination, target: Link) {
  // Raw IDs give us no initialization deadline.
  if (destination === "progression" && target &&
      (typeof target === "string" || !kinds.progression.some(kind => kind === target.recordType))) {
    throw Error("A fixed class ability can grant only a typed language reference. " +
      "Other grants can take effect before Hero Lab knows an archetype has disabled the ability.");
  }
  if (!target || typeof target === "string") return requireLinkKind(target, ...kinds[destination]);
  if (!["grant", "definition", "reference"].includes(target.kind))
    throw Error("Expected an existing record to grant");
  if (target.kind === "grant") {
    if (target.special) throw Error("Expected an existing ability");
    if (target.properties !== undefined) {
      checkDictionary(target.properties, target.id + " grant properties");
      for (const [group, value] of Object.entries(target.properties)) {
        if (typeof value !== "string")
          throw Error(target.id + " — Expected text for grant property " + group + ", received " + describeInput(value));
        identifier(group);
        if (group === "Custom") identifier(value);
        else if (!/^\w{1,10}$/.test(value)) throw Error("Invalid granted property " + group + ": " + value);
      }
    }
    // An external ID may have no known kind.
    if (!("recordType" in target)) {
      requireLinkKind(target.id, ...kinds[destination]);
      return target;
    }
  }
  // Weapon initialization can run at First/495, before either condition.
  if (target.recordType === "weapon" && (destination === "equipment" || destination === "advancement")) {
    const condition = destination === "equipment" ? "equipment status" : "companion advancement";
    throw Error("Cannot grant " + target.id + " because weapons initialize before " + condition + " is known");
  }
  return requireLinkKind(target, ...kinds[destination]);
}

function checkFeature(feature: AdjustmentFeature) {
  if (feature?.kind !== "grant") throw Error("Expected an existing record to grant or special(...) for a new ability, received " + describeInput(feature));
  if (feature.special) {
    thingId(feature.id);
    if ("recordType" in feature || "properties" in feature) throw Error("A new special cannot also reference an existing record");
    return;
  }
  checkedGrant("adjustment", feature);
}

// Validate before analysis and profile deduplication. Only adjustments
// can also define their own abilities, activations and resources.
export function checkAdjustmentGrants(rule: Adjustment) {
  for (const [index, grant] of rule.grants.entries()) {
    if (grant?.kind === "ability" || grant?.kind === "activation" || grant?.kind === "resource") continue;
    withRuleContext("grants[" + index + "]", () => checkFeature(grant));
  }
  for (const profile of rule.profiles ?? []) {
    for (const [index, feature] of (profile.grants ?? []).entries())
      withRuleContext("profile " + profile.name + " grants[" + index + "]", () => checkFeature(feature));
  }
}

// An autotag assigns an existing tag. It cannot introduce a new Custom ID.
export function grantMarkers(ids: readonly string[]) {
  return Array.from(new Set(ids), tag => ({ group: "Custom", tag, name: tag }));
}

// A plain ID could denote a feat wherever a typed feat is legal.
export function benefitTags(destination: Destination, kind?: string) {
  const mayBeFeat = kind === undefined && kinds[destination].some(k => k === "feat");
  return kind === "feat" || mayBeFeat ? [tag("thing", "skipprereq")] : [];
}

export function grantLink<D extends Destination>(
  destination: D, target: GrantTarget<NoInfer<D>>, tags: Parameters<typeof link>[1] = [], values?: Parameters<typeof link>[2],
) {
  const ref = checkedGrant(destination, reference(target));
  const properties = typeof ref !== "string" && ref.kind === "grant" ? ref.properties : undefined;
  const inherited = Object.entries(properties ?? {}).map(([group, value]) => tag(group, value));
  const kind = typeof ref === "string" ? undefined : ref.recordType;
  return link(typeof ref === "string" ? ref : ref.id, [...inherited, ...benefitTags(destination, kind), ...tags], values);
}
