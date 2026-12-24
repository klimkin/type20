import type { SaveCheck } from "./checks";
import { grantStages } from "./timing";
import {
  absent, applyValue, assignTag, anchor, atLeast, callable, cases, child, damageReduction, declare, each,
  exitLoop, fieldTest, find, forEachPick, grouped, hasChild, hero, heroValue, increase, innateRanks,
  isMinion, local, lt, master, matchAll, numberField, on, prerequisite, present, requireThat, self, set,
  situational, spellResistance, stopIf, sum, tagged, tagValue, textField, totalLevels, when, without,
  type Numeric, type Program,
} from "../program";
import type { NativeRecord, Prerequisite } from "../adjustment";
import { checkPrerequisite } from "./adjustment-entries";

export const hitDice = heroValue("tHitDice");
export const disabled = stopIf(present(tagValue(self,"Helper","SpcDisable")));
export type HitDiceScaling = {
  armor?: boolean; spellcasting?: boolean; ability?: string;
  innateSkills?: readonly string[]; spellSource?: string; resistanceBase?: number;
};
const ranks = (skills: readonly string[],amount: Numeric) => skills.map(id => increase(innateRanks(id),amount));

export function scaleByHitDice(scale: HitDiceScaling) {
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
    ...(scale.ability ? [applyValue(scale.ability,dice)] : []),
    ...ranks(scale.innateSkills ?? [],dice),
    ...(scale.spellSource ? [forEachPick("BaseSpell",[set(numberField("sCL",each),dice)],tagged("Subtype",scale.spellSource))] : []),
  ]));
  return rules;
}

export function racialImprovements(improve: Record<string,number>,skills: readonly string[]) {
  const changes = [
    ...Object.entries(improve).map(([id,n]) => set(numberField("abImprove",child(id)),n)),
    ...ranks(skills,numberField("rHitDice")),
  ];
  return changes.length ? [on("initialize",changes)] : [];
}

export type Requirement = Prerequisite | { message: string } & ({ masterHas: string } | { companion: string } | { raceGroup: string });
export function requirement(req: Requirement): Program {
  if ("test" in req) return checkPrerequisite(req);
  const value = "masterHas" in req ? hasChild(master,req.masterHas) : "companion" in req ?
    tagValue(hero,"CompAvail",req.companion) : tagValue(hero,"RaceGroup",req.raceGroup);
  return requireThat(req.message,present(value));
}

export function companionAdvancement(level: number) {
  if (!Number.isSafeInteger(level) || level < 1) throw Error("Invalid companion level");
  return { stage: grantStages.advancement,
    test: matchAll(grouped(fieldTest("anCompLev",v => atLeast(v,level))),grouped(without("Hero","AltAnimAdv"))) };
}

export function featSituations(entries: readonly { skill: NativeRecord<"skill">; note: string }[]) {
  return on("beforeCompanion",[
    stopIf(present(tagValue(self,"Helper","FtDisable"))),
    ...entries.map(e => situational(find(e.skill.id),e.note,textField("thingname"))),
  ],{ before: "Companion Level Calculated" });
}

type Tier = { fromHD: number; amount: number };
export type Defenses = {
  reduction: { id: string; tiers: readonly Tier[] };
  saves: readonly { target: SaveCheck; amount: number }[];
};
export function defenses({ reduction, saves }: Defenses) {
  const { tiers } = reduction;
  if (tiers.length < 2 || tiers[0]!.fromHD !== 1 ||
      tiers.some((t,i) => i > 0 && t.fromHD <= tiers[i-1]!.fromHD)) throw Error("Expected ascending HD tiers from 1");
  const resist = local("resist");
  return on("scaling",[
    declare(resist),
    cases(tiers.slice(1).map((next,i) => [lt(hitDice,next.fromHD),[set(resist,tiers[i]!.amount)]]),
      [set(resist,tiers.at(-1)!.amount)]),
    damageReduction(reduction.id,resist),
    ...saves.map(({ target,amount }) => increase(numberField("Bonus",child(target.picks[0])),amount)),
  ]);
}

export type Familiar = {
  minCasterLevel: number; feat: string; waiveFor: string; resistanceBase: number;
  levelMessage: string; featMessage: string;
};
export function improvedFamiliar(spec: Familiar) {
  const familiar = tagValue(hero,"CompIs","cArcFamil");
  const waived = [absent(familiar),present(tagValue(hero,"CompPower",spec.waiveFor))];
  const resistance = callable("MinionSR",{ srBonus: "number" });
  return [
    on("companion",[when(present(isMinion),[when(present(familiar),[
      assignTag(hero,"Hero","ImpFamil"),assignTag(master,"Hero","ImpFamil"),
    ])])]),
    on("finish",[resistance.invoke({ srBonus: spec.resistanceBase })]),
    prerequisite(spec.levelMessage,...waived,atLeast(numberField("CompLevBas",anchor),spec.minCasterLevel)),
    prerequisite(spec.featMessage,...waived,present(tagValue(master,"HasFeat",spec.feat))),
  ];
}
