import { dataFile, type Portal, type Thing } from "type20/herolab";

type Reading = {
  title: string;
  cells: readonly { name: string; count: number; value?: string }[];
  maximum: number;
  codes: boolean;
  script: (picks: string[]) => string;
};

// Only the adjustment lives on the hero. Each form cell has a private pick.
export function readingForm({ title, cells, maximum, codes, script }: Reading) {
  const cards = cells.map((cell, i) => ({
    ...cell, id: "t20pick" + (i + 1), x: 12 + (i % 3) * 200, y: 38 + Math.floor(i / 3) * 62,
  }));
  const input: Portal = ["portal", { id: "code", style: "editNormal" },
    ["edit", { field: "pDuration", maxlength: 2 }]];
  return dataFile("Type20 Check", [
    ["thing", { id: "pT20Check", name: "Type20 Check", compset: "InPlay", uniqueness: "useronce",
      description: title + ". No stats change." },
      ["tag", { group: "Helper", tag: "NoIncr" }],
      ["tag", { group: "Helper", tag: "AdjSpell" }],
      ["tag", { group: "OthAdjCat", tag: "Spell" }],
      ["eval", { phase: "Render", priority: 150000 }, script(cards.map(c => "gizmo.child[" + c.id + "]"))],
      ["child", { entity: "gT20Read" }, ...cards.map(({ id }) => ["bootstrap", { thing: id }] as const)],
    ],
    ...cards.map(({ id, name, value, count }): Thing => ["thing", { id, name, compset: "InPlay" },
      ...(codes ? [["fieldval", { field: "pDuration", value: value ?? "" }] as const] : []),
      ["fieldval", { field: "pMinimum", value: 0 }],
      ["fieldval", { field: "pMaximum", value: maximum }],
      ["fieldval", { field: "pAdjust", value: count }],
    ]),
    ["portal", { id: "t20Title", style: "lblTitle" }, ["label", { text: title, istitle: "yes" }]],
    ["template", { id: "t20Card", name: "Reading card", compset: "InPlay" },
      ["portal", { id: "caption", style: "lblNormal" }, ["label", {}, ["labeltext", {}, "@text = field[name].text"]]],
      ...(codes ? [input] : []),
      ["portal", { id: "counter", style: "incrSimple" }, ["incrementer", { field: "pAdjust" }]],
      ["portal", { id: "status", style: "lblNormal" }, ["label", {}, ["labeltext", {}, "@text = field[abText].text"]]],
      ["position", {}, `portal[caption].left = 5
portal[caption].top = 3
${codes ? `portal[code].width = 38
portal[code].left = 66
portal[code].top = 0` : ""}
portal[counter].width = 62
portal[counter].left = 113
portal[counter].top = 0
portal[status].left = 5
portal[status].top = 25`],
    ],
    ["layout", { id: "lT20Read" },
      ["portalref", { portal: "t20Title" }],
      ...cards.map(({ id }, i) => ["templateref", { template: "t20Card", reference: id, thing: id, taborder: i + 1 }] as const),
      ["position", {}, `portal[t20Title].width = 610
width = 610
height = ${42 + Math.ceil(cards.length / 3) * 62}
${cards.map(({ id, x, y }) => `template[${id}].width = 190
template[${id}].height = 56
template[${id}].left = ${x}
template[${id}].top = ${y}`).join("\n")}`],
    ],
    ["panel", { id: "pT20Read", name: "Type20 reading", entity: "gT20Read" },
      ["layoutref", { layout: "lT20Read" }],
      ["position", {}, "perform layout[lT20Read].render\nwidth = layout[lT20Read].width\nheight = layout[lT20Read].height"],
    ],
  ]);
}
