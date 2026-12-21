import { structureFile, type DataEntry, type Portal, type Thing } from "./document";
import { poolPlan, type PoolPlan } from "./pool-plan";
import { poolScripts } from "./pool-scripts";
import type { Plan } from "./plan";
import { spellReference } from "./scripts";

export function poolStructure(plan: Plan) {
  const { entity, panel } = poolPlan(plan);
  return structureFile(plan.source.name, [["entity", { id: entity, form: panel }]]);
}

// Size for both the reading and the counter grid. Classic keeps the dialog
// frame when toggling Edit effects, so the footer needs a stable position.
function poolFrame({ poolView, checks, consumables, ongoing, choices, n }: PoolPlan) {
  if (poolView !== "effects") return { width: 610, height: 42 + checks.length * 62 };
  const groups = ongoing.length ? [consumables, ongoing] : [consumables];
  const editRows = groups.reduce((sum, group) => sum + Math.ceil(group.length / 2), 0);
  const lines = Math.max(n + groups.length - 1, editRows);
  return { width: 464, height: 42 + (choices.length ? 58 : 0) + (lines + groups.length) * 32 + 62 };
}

function poolPositions(model: PoolPlan) {
  const { pools, switchId, prefix, consumables, ongoing } = model;
  const { width, height } = poolFrame(model);
  if (model.poolView !== "effects") {
    return pools.map(({ id, row, column }) => `template[${id}].width = 190
template[${id}].height = 54
template[${id}].left = ${12 + column * 200}
template[${id}].top = ${38 + row * 62}`).join("\n");
  }

  function section(key: string, items: PoolPlan["pools"]) {
    if (!items.length) return "";
    const header = `portal[${prefix}${key}]`;
    return `${header}.width = ${width}
${header}.top = ypos
ypos += 32
xpos = 12
startrow = ypos
${items.map(({ id }) => `template[${id}].width = stepwidth - 6
template[${id}].height = 30
template[${id}].visible = 1
if (editmode = 0) then
  if (template[${id}].field[pAdjust].value = 0) then
    template[${id}].visible = 0
  endif
endif
if (template[${id}].visible <> 0) then
  template[${id}].left = xpos
  template[${id}].top = ypos
  xpos += stepwidth
  if (xpos >= 452) then
    xpos = 12
    ypos += 32
  endif
endif`).join("\n")}
if (xpos > 12) then
  ypos += 32
endif
portal[${prefix}${key}0].visible = 0
if (ypos = startrow) then
  portal[${prefix}${key}0].visible = 1
  portal[${prefix}${key}0].left = 16
  portal[${prefix}${key}0].top = ypos
  ypos += 32
endif`;
  }
  return `var editmode as number
var stepwidth as number
var xpos as number
var ypos as number
var startrow as number
var total as number
template[${switchId}].width = ${width}
template[${switchId}].height = ${height}
template[${switchId}].left = 0
template[${switchId}].top = 0
editmode = template[${switchId}].field[pAdjust].value
${pools.map(({ id }) => `total += template[${id}].field[pAdjust].value`).join("\n")}
stepwidth = 440
if (editmode <> 0) then
  stepwidth = 220
elseif (total > ${model.n}) then
  stepwidth = 220
endif
ypos = 42${model.choices.length ? `
if (template[${switchId}].field[abValue].value >= 2) then
  ypos += 58
else
  height = ${height - 58}
  template[${switchId}].height = height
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
portal[reroll].left = 397
portal[reroll].top = 9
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
portal[${id}].top = ${id === "selection" ? 38 : 66}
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
    const start = (464 - step * choices.length) / 2;
    align("selection", 12, 440);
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
      ["portal", { id: "heading", style: "lblNormal" }, ["label", { text: `{size 44}{b}${name}` }]],
      ["portal", { id: "edit", style: "chkNormal" }, ["checkbox", { field: "pAdjust", message: "Edit effects" }]],
      ["portal", { id: "summary", style: "lblNormal" }, ["label", {}, ["labeltext", {}, "@text = field[abText].text"]]],
      ["portal", { id: "hint", style: "lblNormal" }, ["label", {}, ["labeltext", {}, "@text = field[livename].text"]]],
      ...extra,
      ["position", {}, `portal[heading].left = 16
portal[heading].top = 6
portal[edit].left = 16
portal[edit].top = height - 59
portal[edit].width = 130
portal[summary].left = 300
portal[summary].top = height - 57
portal[hint].left = 16
portal[hint].top = height - 29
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
    ["portal", { id: model.prefix + id + "0", style: "lblNormal" }, ["label", { text: "{text 746c61}None" }]],
  ]);
  const { width, height } = poolFrame(model);
  const editing = `container.child[${switchId}].field[pAdjust].value`;
  const caption = effects ? "@text = field[livename].text" : "@text = field[name].text";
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
    ...(effects ? [] : [["portal", { id: title, style: "lblTitle" },
      ["label", { text: `Granted (${n} total)     /     Spend on In-Play     /     Ongoing effects apply automatically`, istitle: "yes" }]] as const]),
    ...sections,
    ...controls(model),
    ["template", { id: template, name: name + " pool", compset: "InPlay" },
      ["portal", { id: "caption", style: "lblNormal" }, ["label", {}, ["labeltext", {}, caption]]],
      ["portal", { id: "counter", style: "incrSimple" }, ["incrementer", { field: "pAdjust" }]],
      ["portal", { id: "status", style: "lblNormal" }, ["label", {}, ["labeltext", {}, "@text = field[abText].text"]]],
      ["position", {}, `portal[caption].left = 5
portal[caption].top = 3
portal[counter].width = 58
portal[counter].left = width - 60
portal[counter].top = 0
portal[status].left = 5
portal[status].top = 25${effects ? `
portal[counter].visible = ${editing}
portal[status].visible = 1 - ${editing}
portal[status].width = 66
portal[status].left = width - 70
portal[status].top = 3` : ""}`],
    ],
    ["layout", { id: layoutId },
      ...(effects ? [] : [["portalref", { portal: title }] as const]),
      ...sections.map(([, { id }]) => ["portalref", { portal: id }] as const),
      ...switchPick.map(() => ["templateref", { template: switchId, reference: switchId, thing: switchId, taborder: 1 }] as const),
      ...pools.map(({ id }, i) => ["templateref", { template, reference: id, thing: id, taborder: i + 1 + switchPick.length }] as const),
      ["position", {}, `${effects ? "" : `portal[${title}].width = 610\n`}width = ${width}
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
