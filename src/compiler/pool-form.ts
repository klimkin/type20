import type { Portal } from "./document";
import { ownerForm } from "./owner-form";
import type { PoolPlan } from "./pool-plan";
import { storage } from "./saved-state";

type Pool = PoolPlan["pools"][number];
function label(id: string, script: string): Portal {
  return ["portal", { id, style: "lblNormal" }, ["label", {}, ["labeltext", {}, script]]];
}

function caption(plan: PoolPlan, pool: Pool) {
  const { count, slot, label, target, mod, consumable } = pool;
  const magnitude = mod.operation === "maximum" ? Math.abs(mod.delta) : "amount * " + Math.abs(mod.delta);
  return `var amount as number
var spent as number
var remain as number
var style as string
var mark as string
@text = "${label}    0"
doneif (length(${storage}) <> ${plan.state.empty.length})
amount = ${count}
@text = "${label}    " & amount
${plan.poolView === "effects" ? "doneif (field[pAdjust].value <> 0)" : ""}
if (field[pIsOn].value = 0) then
  style = "{text 746c61}"
endif
${consumable ? `spent = asc(mid(${storage},${plan.state.empty.length-plan.size+slot},1)) - 48
remain = amount - spent
if (remain < 0) then
  @text = "${label}    Min " & spent
  done
elseif (remain = 0) then
  style = "{text 746c61}"
elseif (compare(mid(${storage},${2+plan.pools.length+slot},1),"A") = 0) then
  style = "{text 005a50}{b}"
  mark = "  " & chr(149)
endif
@text = style & "${label}    " & remain & " / " & amount & mark` : `remain = ${magnitude}
@text = style & "${target}    ${mod.delta < 0 ? "-" : "+"}" & remain`}`;
}

export function poolForm(plan: PoolPlan) {
  const { prefix, source: { name }, n, pools, consumables, ongoing, choices, reroll, state } = plan;
  const effects = plan.poolView === "effects";
  const width = 536;
  const rows = Math.ceil(consumables.length / 2) + Math.ceil(ongoing.length / 2);
  const height = 100 + (choices.length ? 58 : 0) + (Math.max(rows, n + 1) + (ongoing.length ? 2 : 1)) * 32;
  const portals: Portal[] = [];
  const lines: string[] = [];
  function place(control: Portal, x: number | string, y: number | string, w: number | string, show = "1") {
    portals.push(control);
    const p = "portal[" + control[1].id + "]";
    lines.push(`${p}.left = ${x}\n${p}.top = ${y}\n${p}.width = ${w}\n${p}.visible = ${show}`);
  }
  lines.push(`var editmode as number
var ypos as number
var xpos as number
var startrow as number
var stepwidth as number
var total as number
var rowwidth as number
var showrow as number
var valid as number
var choose as number
var roll as number
editmode = ${effects ? "field[pAdjust].value" : "1"}
if (length(${storage}) = ${state.empty.length}) then
  valid = 1
${pools.map(p => "  total += " + p.count).join("\n")}
endif
stepwidth = 512
if (editmode <> 0) then
  stepwidth = 256
elseif (total > ${n}) then
  stepwidth = 256
endif
rowwidth = stepwidth - 12
if (editmode <> 0) then
  rowwidth = 180
endif
if (field[abValue].value >= 2) then
  choose = 1
endif
if (field[abValue].value = 1) then
  roll = 1
elseif (field[abValue].value = 3) then
  roll = 1
endif
ypos = 70`);
  place(["portal", { id: "heading", style: "lblNormal" }, ["label", { text: "{size 44}{b}" + name }]], 14, 6, 196);
  if (effects) place(["portal", { id: "edit", style: "chkNormal" },
    ["checkbox", { field: "pAdjust", message: "Edit effects" }]], 221, 10, 137, "valid");
  place(label("hint", '@text = field[abText2].text'), 14, 39, 510);
  place(label("summary", `var total as number
if (length(${storage}) = ${state.empty.length}) then
${pools.map(p => "  total += " + p.count).join("\n")}
endif
@text = total & " / ${n} assigned"`), 360, height-33, 165, "editmode");
  if (reroll) place(["portal", { id: "reroll", style: "actSmall" },
    ["action", { action: "trigger", buttontext: "Reroll",
      confirm: `Replace all ${n} results and reset spent uses? This cannot be undone.` },
      ["trigger", {}, "field[pMode].value = 1"]]], 463, 9, 50, "roll");
  if (effects && choices.length) {
    place(label("selection", `@text = "${plan.hints?.choice ?? "Choice"}${reroll ? " for next draw" : ""}"
${choices.map((input, i) => `if (field[abUserVal].value = ${i+1}) then
  @text = @text & "   ${input}"
endif`).join("\n")}`), 14, 66, 500, "choose");
    choices.forEach((input, i) => place(["portal", { id: "pick"+i, style: "actSmall" },
      ["action", { action: "trigger", buttontext: input }, ["trigger", {}, `field[abUserVal].value = ${i+1}`]]],
      14+i*80, 94, 50, "choose"));
    lines.push("if (choose <> 0) then\n  ypos += 58\nendif");
  }
  function section(id: string, title: string, items: Pool[]) {
    if (!items.length) return;
    place(["portal", { id, style: "lblTitle" }, ["label", { text: title, istitle: "yes" }]], 4, "ypos", width-8, "showrow");
    lines.push(`if (showrow <> 0) then
  ypos += 32
endif
startrow = ypos
xpos = 12`);
    for (const p of items) {
      lines.push(`showrow = editmode
if (valid <> 0) then
  if (${p.count} > 0) then
    showrow = 1
  endif
endif`);
      place(label("row"+p.index, caption(plan,p)), "xpos", "ypos", "rowwidth", "showrow");
      state.buttons(p.index,n).forEach((button,i) => place(button, "xpos + " + (182+i*32), "ypos", 30, "editmode"));
      lines.push(`if (showrow <> 0) then
  xpos += stepwidth
  if (xpos >= 524) then
    xpos = 12
    ypos += 32
  endif
endif`);
    }
    lines.push(`if (xpos > 12) then
  ypos += 32
endif
showrow = 0
if (ypos = startrow) then
  if (valid <> 0) then
    showrow = 1
  endif
endif`);
    place(["portal", { id: id+"0", style: "lblNormal" }, ["label", { text: "{text 746c61}None" }]], 14, "ypos", width - 28, "showrow");
    lines.push("if (showrow <> 0) then\n  ypos += 32\nendif");
  }
  function start() {
    lines.push("showrow = valid\nif (editmode <> 0) then\n  showrow = 1\nendif");
  }
  start();
  section("uses", consumables.every(p => p.mod.delta > 0) ? "One-use bonuses" : "One-use effects", consumables);
  start();
  section("lasting", plan.endWhen === "manual" ? "Permanent effects" : "Ongoing effects", ongoing);
  return ownerForm(prefix, name + " reading", width, height, portals, lines.join("\n"));
}
