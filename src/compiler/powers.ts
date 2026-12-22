import { key, evaluate } from "./records";
import type { ThingPart } from "./document";
import { literal } from "./plan";
import type { NativeRecord } from "../adjustment";

export function featSituations(entries: readonly { skill: NativeRecord<"skill">; note: string }[]) {
  return evaluate({ phase: "First", priority: 497 }, [
    "doneif (tagis[Helper.FtDisable] <> 0)",
    ...entries.map(e => `#situational[hero.childfound[${key(e.skill.id)}], "${literal(e.note)}", field[thingname].text]`),
  ].join("\n"), "Companion Level Calculated");
}

type Tier = { fromHD: number; amount: number };
export type Defenses = {
  reduction: { id: string; tiers: readonly Tier[] };
  saves: Record<string, number>;
};

export function defenses({ reduction, saves }: Defenses) {
  const { tiers } = reduction;
  if (tiers.length < 2 || tiers[0]!.fromHD !== 1 ||
      tiers.some((t,i) => i > 0 && t.fromHD <= tiers[i-1]!.fromHD)) throw Error("Expected ascending HD tiers from 1");
  return evaluate({ phase: "PostLevel", priority: 10000 }, [
    "var resist as number",
    ...tiers.map(({amount}, i) => {
      const next = tiers[i+1];
      const branch = next ? `${i ? "elseif" : "if"} (herofield[tHitDice].value < ${next.fromHD}) then` : "else";
      return `${branch}\n  resist = ${amount}`;
    }),
    "endif", `#applydr[${key(reduction.id)}, resist]`,
    ...Object.entries(saves).map(([save,n]) => `hero.child[${key(save)}].field[Bonus].value += ${n}`),
  ].join("\n"));
}

export type Familiar = {
  minCasterLevel: number; feat: string; waiveFor: string; resistanceBase: number;
  levelMessage: string; featMessage: string;
};

export function improvedFamiliar(spec: Familiar): ThingPart[] {
  const validate = (message: string, condition: string): ThingPart =>
    ["prereq", { message }, ["validate", {}, `validif (hero.tagis[CompIs.cArcFamil] = 0)
validif (hero.tagis[CompPower.${key(spec.waiveFor)}] <> 0)
validif (${condition})`]];
  return [
    evaluate({ phase: "First", priority: 501, index: 2 }, `if (hero.isminion <> 0) then
  if (hero.tagis[CompIs.cArcFamil] <> 0) then
    perform hero.assign[Hero.ImpFamil]
    perform master.assign[Hero.ImpFamil]
  endif
endif`),
    evaluate({ phase: "Final", priority: 10000, index: 3 }, `var srBonus as number
srBonus = ${spec.resistanceBase}
call MinionSR`),
    validate(spec.levelMessage, `anchor.field[CompLevBas].value >= ${spec.minCasterLevel}`),
    validate(spec.featMessage, `master.tagis[HasFeat.${key(spec.feat)}] <> 0`),
  ];
}

export type Stance = {
  bonus: { base: number; everyLevels: number; target: string; field: string };
  roundsFrom: string; requiresState: string; exclusiveGroup: string;
  conflict: string; summary: readonly [string, string];
};
export function stanceScripts(s: Stance): ThingPart[] {
  const { bonus, conflict } = s;
  if (!Number.isInteger(bonus.everyLevels) || bonus.everyLevels < 1) throw Error("Invalid level interval");
  const group = key(s.exclusiveGroup);
  const active = "doneif (field[abilActive].value = 0)";
  return [
    evaluate({ phase: "PostLevel", priority: 10000 }, `field[abValue].value += round(field[xTotalLev].value / ${bonus.everyLevels},0,-1) + ${bonus.base}
field[abDuration].value += #attrbonus1[${key(s.roundsFrom)}]`),
    evaluate({ phase: "Render", priority: 10000, index: 2 },
      `field[abSumm].text = "${literal(s.summary[0])}" & signed(field[abValue].value) & "${literal(s.summary[1])}"`),
    evaluate({ phase: "PostAttr", priority: 10000, index: 3 }, `doneif (tagis[Helper.SpcDisable] <> 0)
doneif (hero.tagis[Hero.${key(s.requiresState)}] = 0)
${active}
hero.childfound[${key(bonus.target)}].field[${key(bonus.field)}].value += field[abValue].value`),
    evaluate({ phase: "First", priority: 300, index: 4 }, `${active}
perform hero.assign[Hero.${group}]`),
    ["evalrule", { phase: "Validation", priority: 5000, message: conflict, summary: conflict },
      `validif (hero.tagcount[Hero.${group}] < 2)
validif (field[abilActive].value = 0)`],
  ];
}

export function clearUnusedTag(group: string, flag: string, component: string, exclude: string, fields: readonly string[]) {
  const target = key(group)+"."+key(flag);
  if (!fields.length) throw Error("Missing occupancy fields");
  const criteria = fields.map(f => `fieldval:${key(f)} <> 0`).join(" | ");
  return evaluate({ phase: "PreLevel", priority: 10010, index: 1 }, `doneif (hero.tagis[${target}] = 0)
var held as number
held = 0
foreach pick in hero from ${key(component)} where "!component.${key(exclude)} & (${criteria})"
  held += 1
nexteach
if (held = 0) then
  perform hero.delete[${target}]
endif`);
}
