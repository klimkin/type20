import { drawScripts, modifierWrites } from "./scripts";
import type { Thing } from "./document";
import type { PoolPlan } from "./pool-plan";
import { parameter } from "./instances";
import { storage } from "./saved-state";

type Pool = PoolPlan["pools"][number];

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
  return `${declarations}
var old as string
trustme
${grants} = ""
if (length(${storage}) = 0) then
  old = field[pDuration].text
  if (length(old) = ${3 * n}) then
    ${grants} = old
    done
  endif
else
  ${reroll ? `doneif (${request} <> 1)
  ${state.check()}` : "done"}
endif
doneif (state.isload <> 0)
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

// The transient draw uses the same encoding as the original row layout.
// Accept an old duration only if every flag and target/modifier pair is known.
function groupDraw({ pools, n, size, state }: PoolPlan) {
  return `var buf as string
var flags as string
var uses as string
var counts as string
var idx as number
var cur as string
var pair as string
var amount as number
var loc as number
var slot as number
buf = ${grants}
${grants} = ""
doneif (length(buf) <> ${3*n})
flags = "${"R".repeat(size)}"
uses = "${"0".repeat(size)}"
counts = "${"0".repeat(pools.length)}"
for idx = 0 to ${n - 1}
  cur = mid(buf,idx,1)
  doneif (pos("RNAPX",cur) = -1)
  pair = mid(buf,${n}+idx*2,2)
  loc = -1
${pools.map(({ index, key, slot }) => `  if (compare(pair,"${key}") = 0) then
    loc = ${index}
    slot = ${slot}
  endif`).join("\n")}
  doneif (loc < 0)
  amount = asc(mid(counts,loc,1)) - 47
  counts = left(counts,loc) & amount & right(counts,${pools.length-1}-loc)
  if (slot >= 0) then
    if (compare(cur,"X") = 0) then
      amount = asc(mid(uses,slot,1)) - 47
      uses = left(uses,slot) & amount & right(uses,${size-1}-slot)
    elseif (compare(cur,"A") = 0) then
      flags = left(flags,slot) & "A" & right(flags,${size-1}-slot)
    endif
  endif
next
trustme
if (compare(field[pDuration].text,buf) = 0) then
  field[pDuration].text = ""
endif
${storage} = "${state.version}" & counts & flags & uses`;
}

function prepare({ state, pools, consumables, ongoing, size, n }: PoolPlan) {
  const offset = 2 + pools.length;
  return `var flags as string
var uses as string
var spent as number
var total as number
var awards as string
var slot as number
var busy as number
var amount as number
${grants} = ""
${state.check()}
flags = mid(${storage},${offset},${size})
uses = right(${storage},${size})
${consumables.map(p => `amount = ${p.count}
awards = awards & amount`).join("\n")}
${ongoing.map(p => "total += " + p.count).join("\n")}
for slot = 0 to ${size-1}
  spent = asc(mid(uses,slot,1)) - 48
  doneif (spent < 0)
  doneif (spent > 9)
  doneif (pos("RAP",mid(flags,slot,1)) = -1)
  amount = asc(mid(awards,slot,1)) - 48
  total += amount
  if (compare(mid(flags,slot,1),"R") <> 0) then
    if (spent = amount) then
      flags = left(flags,slot) & "R" & right(flags,${size-1}-slot)
    else
      busy += 1
    endif
  endif
  if (spent > amount) then
    total = -100
  endif
next
doneif (busy > 1)
if (total = ${n}) then
  if (field[pIsOn].value <> 0) then
    ${grants} = awards
  endif
endif
if (length(${grants}) = 0) then
  slot = pos(flags,"A")
  if (slot <> -1) then
    flags = left(flags,slot) & "P" & right(flags,${size-1}-slot)
  endif
endif
if (compare(flags,mid(${storage},${offset},${size})) <> 0) then
  trustme
  ${storage} = left(${storage},${offset}) & flags & uses
endif`;
}

// Only unchecking the active instance spends a use. The parent flags
// survive disappearance of all instances while the adjustment is off.
function ability({ abilityId, size, pools, source: { name } }: PoolPlan): Thing {
  const offset = 2 + pools.length;
  return ["thing", { id: abilityId, name: name + " bonus", compset: "Ability",
    description: "Activate for one roll. Uncheck to spend one use." },
    ["tag", { group: "Helper", tag: "ShowSpec" }],
    ["tag", { group: "Helper", tag: "SpecUp" }],
    ["tag", { group: "Hide", tag: "Statblock" }],
    ["tag", { group: "User", tag: "Activation" }],
    ["tag", { group: "User", tag: "NoAutoName" }],
    ["eval", { phase: "PreLevel", priority: 9950, index: 1 }, `var flags as string
var uses as string
var flag as string
var spent as number
var remain as number
var saved as string
var slot as number
slot = ${parameter} - 1
saved = root.${storage}
if (length(root.${grants}) = ${size}) then
  flags = mid(saved,${offset},${size})
  uses = right(saved,${size})
  flag = mid(flags,slot,1)
  spent = asc(mid(uses,slot,1)) - 48
  remain = asc(mid(root.${grants},slot,1)) - 48 - spent
endif
trustme
if (root.${request} = 2) then
  field[abilActive].value = 0
endif
if (remain <= 0) then
  field[abilActive].value = 0
  perform delete[User.Activation]
  perform delete[Helper.ShowSpec]
  done
endif
if (compare(flag,"P") = 0) then
  flag = "A"
elseif (state.isload = 0) then
  if (field[abilActive].value <> 0) then
    if (pos(flags,"A") = -1) then
      if (pos(flags,"P") = -1) then
        flag = "A"
      endif
    endif
  elseif (compare(flag,"A") = 0) then
    flag = "R"
    spent += 1
    remain -= 1
    uses = left(uses,slot) & spent & right(uses,${size-1}-slot)
  endif
endif
flags = left(flags,slot) & flag & right(flags,${size-1}-slot)
saved = left(saved,${offset}) & flags & uses
if (compare(saved,root.${storage}) <> 0) then
  root.${storage} = saved
endif
field[abilActive].value = 0
if (compare(flag,"A") = 0) then
  field[abilActive].value = 1
elseif (remain = 0) then
  perform delete[User.Activation]
  perform delete[Helper.ShowSpec]
endif`],
    ["eval", { phase: "Render", priority: 150001, index: 2 }, `var granted as number
var spent as number
var remain as number
var slot as number
slot = ${parameter} - 1
doneif (length(root.${grants}) <> ${size})
granted = asc(mid(root.${grants},slot,1)) - 48
spent = asc(mid(root.${storage},${offset + size}+slot,1)) - 48
remain = granted - spent
doneif (remain <= 0)
field[livename].text = "${name} - " & field[actName].text & " (" & remain & "/" & granted & ")"`],
  ];
}

function apply(plan: PoolPlan) {
  const { consumables, ongoing, state, size, pools } = plan;
  function write({ mod, picks, consumable, slot, count }: Pool) {
    const writes = modifierWrites(mod, picks, consumable ? undefined : "amount");
    if (mod.operation === "maximum") writes.unshift("bonus = " + mod.delta);
    const test = consumable ? `compare(mid(flags,${slot},1),"A") = 0` : "amount > 0";
    return `${consumable ? "" : "amount = " + count + "\n"}if (${test}) then\n  ${writes.join("\n  ")}\nendif`;
  }
  const permanent = ongoing.map(write).join("\n");
  const expires = plan.endWhen === "allConsumed";
  return `var bonus as number
var amount as number
var flags as string
if (${request} <> 0) then
  trustme
  ${request} = 0
endif
doneif (field[pIsOn].value = 0)
${state.check()}
${expires ? "" : permanent}
doneif (length(${grants}) <> ${size})
flags = mid(${storage},${2 + pools.length},${size})
${expires ? `var idx as number
var remain as number
for idx = 0 to ${size - 1}
  remain += asc(mid(${grants},idx,1))
  remain -= asc(mid(${storage},${state.empty.length-size}+idx,1))
next
doneif (remain <= 0)
${permanent}` : ""}
${consumables.map(write).join("\n")}`;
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
