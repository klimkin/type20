import { initializeOrReset } from "./lifecycle";
import { eq,local,ne,numberField,textField } from "./expressions";
import { length } from "./collections";
import { allowEdits,declare,renderEffects,set,stop,when } from "./effects";
import { groupDraw } from "./group-draw";
import { apply } from "./pool-apply";
import { drawScripts } from "./scripts";
import type { Thing } from "./document";
import type { PoolPlan } from "./pool-plan";
import { prepare, activation } from "./pool-lifecycle";
import { storage } from "./saved-state";


const mode = "field[abValue].value";
const request = "field[pMode].value";
const choice = "field[abUserVal].value";
const hint = "field[abText2].text";
const grants = "field[abText].text";

function choiceDisplay(plan: PoolPlan) {
  return `${mode} = 0
${plan.cases.map(({tags, input}) => {
    const match = tags.length ? tags.map(t => "hero.tagis[" + t + "]").join(" + ") + " = " + tags.length : "1 = 1";
    return `if (${match}) then
  ${input === "DRAW" ? `${mode} = 1` : `if (${mode} <> 3) then
    ${mode} = 2
    if (${choice} = ${plan.choices.indexOf(input) + 1}) then
      ${mode} = 3
    endif
  endif`}
endif`;
  }).join("\n")}${plan.reroll ? "" : `
if (length(${storage}) <> 0) then
  ${mode} = 0
endif`}`;
}

function initialize(plan: PoolPlan) {
  const { n, state, choices, reroll } = plan;
  const { declarations, resolve, draw, result } = drawScripts(plan);
  const select = choices.map((input,i) => `  if (${choice} = ${i+1}) then
    buf = "${input}"
  endif`).join("\n");
  const old = local("old","string");
  const pending = textField("abText");
  const setup = renderEffects([
    declare(old),allowEdits,set(pending,""),
    ...initializeOrReset({
      fresh: eq(length(state.layout.backing),0),
      restore: [set(old,textField("pDuration")),when(eq(length(old),3*n),[set(pending,old),stop])],
      initialize: [],
      ...(reroll && { reset: { skipWhen: ne(numberField("pMode"),1),validate: [state.layout.header,state.counts.verify] } }),
    }),
  ]);
  return `${declarations}
${setup}
buf = "DRAW"
${plan.poolView === "effects" ? (choices.length ? `${choiceDisplay(plan)}
if (${mode} >= 2) then
${select}
endif` : "") : `if (length(field[pDuration].text) <> 0) then
  buf = uppercase(field[pDuration].text)
endif`}
${resolve}
${plan.poolView === "effects" ? `if (matches <> 1) then
  if (length(${storage}) = 0) then
    field[pAdjust].value = 1
  endif
  done
endif
field[pAdjust].value = 0` : "doneif (matches <> 1)"}
${draw}
${grants} = ${result}${reroll ? `
if (${request} = 1) then
  ${request} = 2
endif` : ""}`;
}

function ability(plan: PoolPlan): Thing {
  const { abilityId,source: { name } } = plan;
  const { toggle,title } = activation(plan);
  return ["thing", { id: abilityId, name: name + " bonus", compset: "Ability",
    description: "Activate for one roll. Uncheck to spend one use." },
    ["tag", { group: "Helper", tag: "ShowSpec" }],
    ["tag", { group: "Helper", tag: "SpecUp" }],
    ["tag", { group: "Hide", tag: "Statblock" }],
    ["tag", { group: "User", tag: "Activation" }],
    ["tag", { group: "User", tag: "NoAutoName" }],
    ["eval", { phase: "PreLevel", priority: 9950, index: 1 }, toggle],
    ["eval", { phase: "Render", priority: 150001, index: 2 }, title],
  ];
}

function display(plan: PoolPlan) {
  const { n, size, pools, consumables, ongoing, source: { name }, state } = plan;
  const penalties = ongoing.every(p => p.mod.delta < 0);
  return `var uses as string
var spent as number
var remain as number
var granted as number
var total as number
var nleft as number
var nperm as number
var warn as string
${choiceDisplay(plan)}
field[livename].text = "${name} - Set up"
${hint} = "${plan.hints?.missing ?? plan.prompt}"
if (${mode} = 2) then
  ${hint} = "Choose an option below or enter the effects manually."
endif
doneif (length(${storage}) = 0)
${hint} = "Check saved data before editing."
${state.check()}
uses = right(${storage},${size})
${consumables.map(({slot,count,label}) => `spent = asc(mid(uses,${slot},1)) - 48
remain = ${count} - spent
nleft += remain
granted += ${count}
if (remain < 0) then
  warn = "${label} needs at least " & spent & "."
endif`).join("\n")}
${ongoing.map(({count}) => "nperm += " + count).join("\n")}
total = granted + nperm
field[livename].text = "${name} (" & nleft & "/" & granted & ")"
${plan.endWhen === "manual" && ongoing.length ? `if (nleft = 0) then
  if (nperm = 1) then
    field[livename].text = "${name} (1 ${penalties ? "penalty" : "effect"})"
  elseif (nperm > 1) then
    field[livename].text = "${name} (" & nperm & " ${penalties ? "penalties" : "effects"})"
  endif
endif` : ""}
if (length(warn) = 0) then
  if (total > ${n}) then
    remain = total - ${n}
    warn = "Remove " & remain & " to reach ${n}."
  elseif (total < ${n}) then
    remain = ${n} - total
    warn = "Add " & remain & " to reach ${n}."
  endif
endif
if (length(warn) <> 0) then
  field[livename].text = "${name} - Edit " & total & "/${n}"
endif
${hint} = warn`;
}

export function poolScripts(plan: PoolPlan) {
  return {
    init: initialize(plan), groupDraw: groupDraw(plan), prepare: prepare(plan),
    ability: ability(plan), apply: apply(plan), display: display(plan),
  };
}
