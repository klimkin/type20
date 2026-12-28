import { isDeepStrictEqual } from "node:util";
import { integerInRange, checkShape, describeInput, withRuleContext } from "../compiler/identity";
import { quantity, signedInteger, referenceId } from "./validation";
import { type CatalogRecord, type RecordRef } from "../compiler/records";
import { checks, type SaveCheck } from "./checks";
import { grantStages } from "./timing";
import {
  absent, applyValue, assignTag, anchor, atLeast, callable, cases, child, damageReduction, declare, each,
  exitLoop, fieldTest, forEachPick, grouped, hasChild, hero, heroValue, increase, innateRanks,
  isMinion, local, lt, master, matchAll, numberField, on, prerequisite, present, requireThat, self, set,
  spellResistance, stopIf, sum, tagged, tagValue, totalLevels, when, without,
  type Numeric, type Program,
} from "../program";
import type { Prerequisite } from "../adjustment";
import { checkPrerequisite } from "./adjustment-entries";
import type { RaceGroup } from "./references";

export const hitDice = heroValue("tHitDice");
export const disabled = stopIf(present(tagValue(self,"Helper","SpcDisable")));
export type HitDiceScaling = {
  armor?: boolean; spellcasting?: boolean; ability?: RecordRef<"ability">;
  innateSkills?: readonly RecordRef<"skill">[]; spellSource?: string; resistanceBase?: number;
};
function ranks(skills: readonly RecordRef<"skill">[], amount: Numeric, label: string) {
  const seen = new Set<string>();
  return skills.map((skill, index) => withRuleContext(label + "[" + index + "]", () => {
    const id = referenceId(skill, "skill");
    if (seen.has(id.toLowerCase())) throw Error("Duplicate skill for ranks per hit die: " + id);
    seen.add(id.toLowerCase());
    return increase(innateRanks(id), amount);
  }));
}

export function scaleByHitDice(scale: HitDiceScaling) {
  checkShape(scale, { armor: "boolean?", spellcasting: "boolean?", ability: "value?", innateSkills: "array?",
    spellSource: "string?", resistanceBase: "value?" }, "Hit dice scaling");
  if (scale.resistanceBase !== undefined) quantity(scale.resistanceBase, "base resistance");
  const rules: Program[] = [];
  if (scale.resistanceBase !== undefined) {
    const sr = local("sr");
    rules.push(on("level",[disabled,declare(sr),set(sr,sum(scale.resistanceBase,totalLevels)),spellResistance(sr)],{ index: 2 }));
  }
  const dice = local("val");
  rules.push(on("initialize",[
    disabled,declare(dice),
    forEachPick("BaseRace",[
      set(dice,numberField("rHitDice",each)),
      ...(scale.armor ? [increase(numberField("rAC",each),dice)] : []),
      ...(scale.spellcasting ? [set(numberField("rSpCastLev",each),dice)] : []),exitLoop,
    ]),
    ...(Object.hasOwn(scale, "ability") ? [applyValue(withRuleContext("perHitDie.ability", () => referenceId(scale.ability!, "ability")),dice)] : []),
    ...ranks(scale.innateSkills ?? [],dice,"perHitDie.innateSkills"),
    ...(scale.spellSource ? [forEachPick("BaseSpell",[set(numberField("sCL",each),dice)],tagged("Subtype",scale.spellSource))] : []),
  ]));
  return rules;
}

export type Improvement = { ability: RecordRef<"ability">; amount: number };
export function racialImprovements(improve: readonly Improvement[], skills: readonly RecordRef<"skill">[]) {
  for (const entry of improve) {
    checkShape(entry, { ability: "value", amount: "value" }, "Ability improvement");
    signedInteger(entry.amount, "ability improvement");
  }
  const changes = [
    ...improve.map(({ ability, amount }) => set(numberField("abImprove",child(referenceId(ability, "ability"))),amount)),
    ...ranks(skills,numberField("rHitDice"),"ranksPerHitDie"),
  ];
  return changes.length ? [on("initialize",changes)] : [];
}

export type Requirement = Prerequisite | { message: string } & ({ masterHas: CatalogRecord<"Feat"> | RecordRef<"feat"> } | { companion: RecordRef<"classAbility"> } | { raceGroup: string | RaceGroup });
export function requirement(req: Requirement): Program {
  if ("test" in req) return checkPrerequisite(req);
  if ("masterHas" in req) {
    checkShape(req, { message: "string", masterHas: "value" }, "Requirement");
    return requireThat(req.message, present(hasChild(master, withRuleContext("requirements.masterHas", () => referenceId(req.masterHas, "feat")))));
  }
  if ("companion" in req) {
    checkShape(req, { message: "string", companion: "value" }, "Requirement");
    return requireThat(req.message, present(tagValue(hero, "CompAvail", withRuleContext("requirements.companion", () => referenceId(req.companion, "classAbility")))));
  }
  checkShape(req, { message: "string", raceGroup: "value" }, "Requirement");
  const group = req.raceGroup;
  if (typeof group !== "string" && (group?.group !== "RaceGroup" || typeof group.tag !== "string"))
    throw Error("Expected a race group reference, received " + describeInput(group));
  return requireThat(req.message, present(tagValue(hero, "RaceGroup", typeof group === "string" ? group : group.tag)));
}

export function companionAdvancement(level: number) {
  if (!integerInRange(level, 1)) throw Error("Invalid companion level");
  return { stage: grantStages.advancement,
    test: matchAll(grouped(fieldTest("anCompLev",v => atLeast(v,level))),grouped(without("Hero","AltAnimAdv"))) };
}

export type Tier = { fromHD: number; amount: number };
export type Defenses<T extends readonly Tier[] = readonly Tier[]> = {
  reduction: { ability: RecordRef<"ability">; tiers: T & (T["length"] extends 0 | 1 ? never : unknown) };
  saves: readonly { target: SaveCheck; amount: number }[];
};
export function defenses(spec: Defenses) {
  checkShape(spec, { reduction: "value", saves: "array" }, "Defenses");
  const { reduction, saves } = spec;
  checkShape(reduction, { ability: "value", tiers: "array" }, "Damage reduction");
  const { tiers } = reduction;
  for (const tier of tiers) {
    checkShape(tier, { fromHD: "value", amount: "value" }, "Damage reduction tier");
    quantity(tier.fromHD, "hit dice threshold", undefined, 1);
    quantity(tier.amount, "damage reduction");
  }
  for (const save of saves) {
    checkShape(save, { target: "value", amount: "value" }, "Saving throw");
    if (![checks.saves, checks.fortitude, checks.reflex, checks.will].some(target => isDeepStrictEqual(target, save.target)))
      throw Error("Expected Fortitude, Reflex, Will or all saves in template defenses for saves.target, received " +
        (save.target && typeof save.target === "object" && "label" in save.target ? save.target.label : describeInput(save.target)));
    signedInteger(save.amount, "save modifier");
  }
  if (tiers.length < 2 || tiers[0]!.fromHD !== 1 ||
      tiers.some((t,i) => i > 0 && t.fromHD <= tiers[i-1]!.fromHD)) throw Error("Expected ascending HD tiers from 1, received " + describeInput(tiers));
  const resist = local("resist");
  return on("scaling",[
    declare(resist),
    cases(tiers.slice(1).map((next,i) => [lt(hitDice,next.fromHD),[set(resist,tiers[i]!.amount)]]),
      [set(resist,tiers.at(-1)!.amount)]),
    damageReduction(referenceId(reduction.ability, "ability"),resist),
    ...saves.map(({ target,amount }) => increase(numberField("Bonus",child(target.picks[0])),amount)),
  ]);
}

export type Familiar = {
  minCasterLevel: number; feat: RecordRef<"feat">; waiveFor: RecordRef<"archetype">; resistanceBase: number;
  levelMessage: string; featMessage: string;
};
export function improvedFamiliar(spec: Familiar) {
  checkShape(spec, { minCasterLevel: "value", feat: "value", waiveFor: "value", resistanceBase: "value",
    levelMessage: "string", featMessage: "string" }, "Familiar");
  quantity(spec.minCasterLevel, "minimum caster level");
  quantity(spec.resistanceBase, "base resistance");
  const familiar = tagValue(hero,"CompIs","cArcFamil");
  const waived = [absent(familiar),present(tagValue(hero,"CompPower",withRuleContext("familiar.waiveFor", () => referenceId(spec.waiveFor, "archetype"))))];
  const resistance = callable("MinionSR",{ srBonus: "number" });
  return [
    on("companion",[when(present(isMinion),[when(present(familiar),[
      assignTag(hero,"Hero","ImpFamil"),assignTag(master,"Hero","ImpFamil"),
    ])])]),
    on("finish",[resistance.invoke({ srBonus: spec.resistanceBase })]),
    prerequisite(spec.levelMessage,...waived,atLeast(numberField("CompLevBas",anchor),spec.minCasterLevel)),
    prerequisite(spec.featMessage,...waived,present(tagValue(master,"HasFeat",withRuleContext("familiar.feat", () => referenceId(spec.feat, "feat"))))),
  ];
}
