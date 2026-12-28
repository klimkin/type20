import type { Step } from "../adjustment";
import { at,type Phase,type Options,type Schedule } from "../compiler/program";
import type { Effects } from "../compiler/effects";

const stages = {
  initialize: { phase: "First" },
  activation: { phase: "First", priority: 300 },
  propertyGrants: { phase: "First", priority: 496 },
  companion: { phase: "First", priority: 501 },
  prepare: { phase: "PreLevel" },
  equippedSkills: { phase: "PreLevel", priority: 5000 },
  occupancy: { phase: "PreLevel", priority: 10010 },
  checkModifiers: { phase: "PreLevel", priority: 10100 },
  level: { phase: "PostLevel" },
  supplement: { phase: "PostLevel", priority: 9999 },
  scaling: { phase: "PostLevel", priority: 10000 },
  combat: { phase: "PostLevel", priority: 10001 },
  attributes: { phase: "PostAttr", priority: 10000 },
  finish: { phase: "Final", priority: 10000 },
  resistanceChecks: { phase: "Final", priority: 10100 },
  damageSummary: { phase: "Final", priority: 500010 },
  summary: { phase: "Render", priority: 10000 },
  display: { phase: "Render", priority: 150000 },
} as const;
export const grantStages = {
  conditional: { phase: "First", priority: 500 },
  activated: { phase: "First", priority: 400 },
  advancement: { phase: "First", priority: 502 },
} as const;

export type Stage = keyof typeof stages | Step | Schedule;
export function on(stage: Stage,body: Effects,options: Options = {}) {
  if (typeof stage !== "string") return at(stage,body,{ explicitIndex: true,...options });
  if (Object.hasOwn(stages, stage)) return at(stages[stage as keyof typeof stages],body,options);
  if (!Object.hasOwn(timing, stage)) throw Error("Unknown program stage: " + stage);
  const [phase, priority] = timing[stage as Step];
  return at({ phase, priority }, body, options);
}

export const timing: Record<Step, [Phase, number]> = {
  selectForm: ["First", 50],
  beforeForm: ["First", 900],
  reach: ["Render", 1000],
  form: ["First", 1000],
  weight: ["PreLevel", 1000],
  gear: ["PreLevel", 11000],
  weaponAttack: ["First", 20000],
  equipment: ["First", 20000],
  checks: ["PreLevel", 10000],
  naturalArmor: ["PreLevel", 10000],
  conditionBonus: ["PreLevel", 10000],
  abilities: ["PostLevel", 19000],
  afterLevels: ["PostLevel", 12000],
  attributeBonus: ["PreAttr", 10000],
  scoresReady: ["PostAttr", 1000],
  afterAttributes: ["PostAttr", 12000],
  damage: ["PreAttr", 10000],
  difficulty: ["PostAttr", 20000],
  abilityValue: ["PostAttr", 10000],
  enhancement: ["First", 10000],
  weaponQuality: ["PreLevel", 5000],
  replaceType: ["PreLevel", 25000],
  extendType: ["PreLevel", 25050],
  presentation: ["Render", 99999999],
  actorSummary: ["Final", 999999],
  damageNote: ["Final", 20500],
  situational: ["Final", 25000],
};

// Steps have different input deadlines, but actions at the same phase
// and priority must share a script to preserve declaration order.
const steps = Object.keys(timing) as Step[];
export function scriptStep(step: Step): Step {
  const [phase, priority] = timing[step];
  return steps.find(key => timing[key][0] === phase && timing[key][1] === priority)!;
}
