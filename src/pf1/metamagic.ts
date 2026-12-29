import { checkObject, checkShape, ruleLabel, thingId, withRuleContext } from "../compiler/identity";
import { type CatalogRecord, type NamedRef, tag } from "../compiler/records";
import { absent, present, requireThat, self, tagValue, type Program } from "../program";
import { parent } from "./expressions";
import { feat } from "./feat";
import { lookup, quantity, requireKind } from "./validation";

const durations = {
  instantaneous: { tag: "Instant", reason: "instantaneous spells" },
  permanent: { tag: "Permanent", reason: "permanent spells" },
  concentration: { tag: "Concent", reason: "spells that require concentration" },
  rounds: { tag: "Round", reason: "spells measured in rounds" },
};

type Modifier = {
  id: string; label: string; slotIncrease: number;
  castingClass?: NamedRef<"class">;
  excludePersonal?: boolean;
  excludeDurations?: readonly (keyof typeof durations)[];
};

function modifierRequirements(modifier: Modifier) {
  const programs: Program[] = [];
  if (modifier.castingClass !== undefined) {
    const source = requireKind(modifier.castingClass, "class");
    if (source.kind !== "reference" || typeof source.name !== "string" || !source.name.trim())
      throw Error("Expected a named casting class");
    // The chooser knows the base spell's duration and range. Only its
    // parent distinguishes which class is actually preparing the spell.
    programs.push(requireThat("Prepare this spell as a " + source.name.toLowerCase() + ".",
      present(tagValue(parent, "SpellType", source.id))));
  }
  if (modifier.excludePersonal)
    programs.push(requireThat("Cannot modify a personal spell.", absent(tagValue(self, "sRange", "Personal"))));
  for (const key of new Set(modifier.excludeDurations)) {
    const duration = lookup(durations, key, "spell duration");
    programs.push(requireThat("Cannot modify " + duration.reason + ".",
      absent(tagValue(self, "sDuration", duration.tag))));
  }
  return programs;
}

export function metamagicFeat(spec: Parameters<typeof feat>[0] & { modifier: Modifier }): CatalogRecord<"Feat"> {
  checkObject(spec, "Metamagic feat");
  const { modifier, ...options } = spec;
  const base = feat(options);
  return withRuleContext(ruleLabel(spec.id, spec.name), () => {
    checkShape(modifier, { id: "string", label: "string", slotIncrease: "value", castingClass: "value?",
      excludePersonal: "boolean?", excludeDurations: "array?" }, "modifier");
    const { id, label, slotIncrease } = modifier;
    thingId(id);
    if (id.toLowerCase() === spec.id.toLowerCase()) throw Error("Use separate IDs for the feat and modifier");
    if (!label.trim()) throw Error("Missing metamagic label");
    quantity(slotIncrease, "slot increase", undefined, 0, 9);
    const { name, description, summary, sources } = spec;
    return {
      ...base, uniqueness: "useronce",
      tags: [...base.tags ?? [], tag("fCategory", "Metamagic")],
      companion: {
        component: "Metamagic", identity: { id, name, ...(description && { description }),
          ...(summary && { summary }), ...(sources && { sources }) },
        uniqueness: "unique", fields: { mmLevel: slotIncrease, mmAbbr: label },
        tags: [tag("MMPrereq", spec.id)],
        programs: modifierRequirements(modifier),
      },
    };
  });
}
