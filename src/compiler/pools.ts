import { structureFile, type DataEntry, type Portal, type Thing } from "./document";
import { poolPlan, type PoolPlan } from "./pool-plan";
import { poolScripts } from "./pool-scripts";
import type { Plan } from "./plan";
import { spellReference } from "./scripts";

export function poolStructure(plan: Plan) {
  const { entity, panel } = poolPlan(plan);
  return structureFile(plan.source.name, [["entity", { id: entity, form: panel }]]);
}

// A compact section has no holes. Editing exposes all of its counters in the
// same order. The next section moves up when fewer rows are needed.
function poolPositions(model: PoolPlan) {
  const { pools, switchId, prefix, consumables, ongoing } = model;
  const size = (id: string) => `template[${id}].width = 190
template[${id}].height = 54`;
  if (model.poolView !== "effects") {
    return pools.map(({ id, row, column }) => `${size(id)}
template[${id}].left = ${12 + column * 200}
template[${id}].top = ${38 + row * 62}`).join("\n");
  }

  function section(key: string, items: PoolPlan["pools"]) {
    if (!items.length) return "";
    const header = `portal[${prefix}${key}]`;
    return `${header}.width = 610
${header}.top = ypos
ypos += 34
xpos = 12
startrow = ypos
${items.map(({ id }) => `${size(id)}
template[${id}].visible = 1
if (editmode = 0) then
  if (template[${id}].field[pAdjust].value = 0) then
    template[${id}].visible = 0
  endif
endif
if (template[${id}].visible <> 0) then
  template[${id}].left = xpos
  template[${id}].top = ypos
  xpos += 200
  if (xpos > 412) then
    xpos = 12
    ypos += 58
  endif
endif`).join("\n")}
if (xpos > 12) then
  ypos += 58
endif
portal[${prefix}${key}0].visible = 0
if (ypos = startrow) then
  portal[${prefix}${key}0].visible = 1
  portal[${prefix}${key}0].left = 16
  portal[${prefix}${key}0].top = ypos
  ypos += 34
endif`;
  }
  return `var editmode as number
var xpos as number
var ypos as number
var startrow as number
template[${switchId}].width = 592
template[${switchId}].height = 62
template[${switchId}].left = 12
template[${switchId}].top = 33
editmode = template[${switchId}].field[pAdjust].value
ypos = 100${model.choices.length ? `
if (template[${switchId}].field[abValue].value >= 2) then
  template[${switchId}].height = 92
  ypos += 30
endif` : ""}
${section("Use", consumables)}
${section("Perm", ongoing)}`;
}

function controls(model: PoolPlan): DataEntry[] {
  const { switchId, choices, reroll, source: { name }, n } = model;
  if (model.poolView !== "effects") return [];
  const extra: Portal[] = [];
  const positions: string[] = [];
  if (reroll) {
    extra.push(["portal", { id: "reroll", style: "actSmall" },
      ["action", { action: "trigger", buttontext: "Reroll",
        confirm: `Replace all ${n} results and reset spent uses? This cannot be undone.` },
        ["trigger", {}, 'field[pSource].text = "Reroll"']]]);
    positions.push(`portal[reroll].width = 50
portal[reroll].left = 530
portal[reroll].top = 5
portal[reroll].visible = 0
if (field[abValue].value = 1) then
  portal[reroll].visible = 1
elseif (field[abValue].value = 3) then
  portal[reroll].visible = 1
endif`);
  }
  if (choices.length) {
    const align = (id: string, left: number, width: number) => positions.push(`portal[${id}].width = ${width}
portal[${id}].left = ${left}
portal[${id}].top = 65
portal[${id}].visible = 0
if (field[abValue].value >= 2) then
  portal[${id}].visible = 1
endif`);
    const label = model.hints?.choice ?? "Choice";
    extra.push(["portal", { id: "selection", style: "lblNormal" }, ["label", {}, ["labeltext", {},
      `@text = "${label}${reroll ? " for next draw" : ""}"
if (field[abValue].value = 3) then
  @text = @text & "   " & ${model.selection.replace("gizmo.", "container.")}
endif`]]]);
    const step = 56;
    const start = 585 - step * choices.length;
    align("selection", 5, start - 10);
    choices.forEach((input, i) => {
      const id = "pick" + i;
      extra.push(["portal", { id, style: "actSmall" },
        ["action", { action: "trigger", buttontext: input },
          ["trigger", {}, `field[pSource].text = "Pick ${input}"`]]]);
      align(id, start + step * i, 50);
    });
  }
  return [
    ["template", { id: switchId, name: name + " controls", compset: "InPlay" },
      ["portal", { id: "edit", style: "chkNormal" }, ["checkbox", { field: "pAdjust", message: "Edit effects" }]],
      ["portal", { id: "summary", style: "lblNormal" }, ["label", {}, ["labeltext", {}, "@text = field[abText].text"]]],
      ["portal", { id: "hint", style: "lblNormal" }, ["label", {}, ["labeltext", {}, "@text = field[livename].text"]]],
      ...extra,
      ["position", {}, `portal[edit].left = 5
portal[edit].top = 4
portal[edit].width = 130
portal[summary].left = 165
portal[summary].top = 6
portal[hint].left = 5
portal[hint].top = 35
${positions.join("\n")}`]],
  ];
}

export function poolEntries(plan: Plan): DataEntry[] {
  const model = poolPlan(plan);
  const { n, pools, consumables, entity, panel, layoutId, title, template, switchId, source: { name } } = model;
  const effects = model.poolView === "effects";
  const switchPick: Thing[] = effects ? [
    ["thing", { id: switchId, name: "Edit effects", compset: "InPlay" },
      ["fieldval", { field: "pMinimum", value: 0 }],
      ["fieldval", { field: "pMaximum", value: 1 }],
      ["fieldval", { field: "pAdjust", value: 0 }]],
  ] : [];
  const switchBoot = switchPick.map(([, { id }]) => ["bootstrap", { thing: id }] as const);
  const headings: [string, string][] = [];
  if (effects) {
    headings.push(["Use", consumables.every(p => p.mod.delta > 0) ? "One-use bonuses" : "One-use effects"]);
    if (model.ongoing.length) headings.push(["Perm", plan.endWhen === "manual" ? "Permanent effects" : "Ongoing effects"]);
  }
  const sections: DataEntry[] = headings.flatMap(([id, label]): DataEntry[] => [
    ["portal", { id: model.prefix + id, style: "lblTitle" }, ["label", { text: label, istitle: "yes" }]],
    ["portal", { id: model.prefix + id + "0", style: "lblNormal" }, ["label", { text: "None. Choose Edit effects to add one." }]],
  ]);
  const height = effects
    ? 110 + (model.choices.length ? 30 : 0) + [consumables, model.ongoing].reduce((h, group) => h + (group.length ? 34 + Math.ceil(group.length / 3) * 58 : 0), 0)
    : 42 + plan.checks.length * 62;
  const counterVisibility = effects ? `\nportal[counter].visible = container.child[${switchId}].field[pAdjust].value` : "";
  const caption = '@text = field[name].text' + (effects ? `
if (container.child[${switchId}].field[pAdjust].value = 0) then
  if (field[pAdjust].value > 1) then
    @text = @text & " x" & field[pAdjust].value
  endif
endif` : "");
  const reference = spellReference(plan);
  const { init, groupDraw, prepare, ability, apply, display } = poolScripts(model);
  const help = [
    effects ? `Open the wrench for your effects. Choose Edit effects to change bonuses and permanent effects.` : `Edit the ${n} grants with the wrench.`,
    "On In-Play activate for a roll, then uncheck to spend one.",
    "Uncheck the adjustment to pause.",
    plan.endWhen === "allConsumed" ? "Effects end with the last use." : "Remove manually.",
    plan.source.help,
  ].filter(Boolean).join(" ");
  return [
    ["thing", { id: plan.id, name, compset: "InPlay", uniqueness: "useronce", description: help },
      ["fieldval", { field: "pSource", value: name }],
      ["fieldval", { field: "pIsOn", value: 1 }],
      ["tag", { group: "Helper", tag: "NoIncr" }],
      ["tag", { group: "Helper", tag: plan.helper }],
      ...(plan.helper === "AdjSpell" ? [["tag", { group: "OthAdjCat", tag: "Spell" }] as const] : []),
      ...consumables.map(({ id }) => ["bootstrap", { thing: id + "U" },
        ["containerreq", { phase: "First", priority: 500 }, "fieldval:pIsOn"]] as const),
      ["eval", { phase: "PreLevel", priority: 9900, index: 1 }, init],
      ["eval", { phase: "PreLevel", priority: 9901, index: 2 }, groupDraw],
      ["eval", { phase: "PreLevel", priority: 9902, index: 3 }, prepare],
      ["eval", { phase: "PreLevel", priority: 10001, index: 4 }, apply],
      ...(reference ? [["eval", { phase: "PreLevel", priority: 11000, index: 5 }, reference] as const] : []),
      ["eval", { phase: "Render", priority: 150000, index: 6 }, display],
      ["child", { entity }, ...switchBoot, ...pools.map(({ id }) => ["bootstrap", { thing: id }] as const)],
    ],
    ...consumables.map(ability),
    ...switchPick,
    ...pools.map(({ id, label }): Thing => ["thing", { id, name: label, compset: "InPlay" },
      ["fieldval", { field: "pMinimum", value: 0 }],
      ["fieldval", { field: "pMaximum", value: n }],
      ["fieldval", { field: "pAdjust", value: 0 }],
    ]),
    ["portal", { id: title, style: "lblTitle" },
      ["label", { text: effects ? `${name} reading` : `Granted (${n} total)     /     Spend on In-Play     /     Ongoing effects apply automatically`, istitle: "yes" }]],
    ...sections,
    ...controls(model),
    ["template", { id: template, name: name + " pool", compset: "InPlay" },
      ["portal", { id: "caption", style: "lblNormal" }, ["label", {}, ["labeltext", {}, caption]]],
      ["portal", { id: "counter", style: "incrSimple" }, ["incrementer", { field: "pAdjust" }]],
      ["portal", { id: "status", style: "lblNormal" }, ["label", {}, ["labeltext", {}, "@text = field[abText].text"]]],
      ["position", {}, `portal[caption].left = 5
portal[caption].top = 3
portal[counter].width = 58
portal[counter].left = 129
portal[counter].top = 0${counterVisibility}
portal[status].left = 5
portal[status].top = 25`],
    ],
    ["layout", { id: layoutId },
      ["portalref", { portal: title }],
      ...sections.map(([, { id }]) => ["portalref", { portal: id }] as const),
      ...switchPick.map(() => ["templateref", { template: switchId, reference: switchId, thing: switchId, taborder: 1 }] as const),
      ...pools.map(({ id }, i) => ["templateref", { template, reference: id, thing: id, taborder: i + 1 + switchPick.length }] as const),
      ["position", {}, `portal[${title}].width = 610
width = 610
height = ${height}
${poolPositions(model)}`],
    ],
    ["panel", { id: panel, name: name + " reading", entity: entity },
      ["layoutref", { layout: layoutId }],
      ["position", {}, `perform layout[${layoutId}].render
width = layout[${layoutId}].width
height = layout[${layoutId}].height`],
    ],
  ];
}
