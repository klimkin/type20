import { dataFile, type Portal } from "type20/herolab";

// Separate user fields let both mock card choices appear in the same dialog.
function menu(id: string, field: string): Portal {
  return ["portal", { id, style: "menuNormal" },
    ["menu_literal", { field, maxvisible: 4 },
      ["choice", { display: "Hammer +1", value: 1 }],
      ["choice", { display: "Hammer +2", value: 2 }],
      ["choice", { display: "Key +1", value: 3 }],
      ["choice", { display: "Key +2", value: 4 }],
    ],
  ];
}

export default dataFile("Type20 Check", [
  ["thing", { id: "pT20Check", name: "Type20 Check", compset: "InPlay", uniqueness: "useronce",
    description: "Test the custom reading dialog. No stats change." },
    ["fieldval", { field: "pMinimum", value: 1 }],
    ["fieldval", { field: "pMaximum", value: 4 }],
    ["fieldval", { field: "pMode", value: 1 }],
    ["tag", { group: "Helper", tag: "NoIncr" }],
    ["tag", { group: "Helper", tag: "AdjSpell" }],
    ["tag", { group: "OthAdjCat", tag: "Spell" }],
    ["eval", { phase: "Render", priority: 150000 },
      'field[livename].text = "Reading " & field[pAdjust].value & " / " & field[pMode].value'],
    ["child", { entity: "gT20Read" }],
  ],
  ["portal", { id: "t20Title", style: "lblTitle" }, ["label", { text: "Edit the reading", istitle: "yes" }]],
  ["template", { id: "t20Cards", name: "Reading", compset: "InPlay" },
    ["portal", { id: "first", style: "lblNormal" }, ["label", { text: "Card 1" }]],
    ["portal", { id: "second", style: "lblNormal" }, ["label", { text: "Card 2" }]],
    menu("cardOne", "pAdjust"),
    menu("cardTwo", "pMode"),
    ["position", {}, `portal[first].left = 20
portal[first].top = 30
portal[second].left = 180
portal[second].top = 30
portal[cardOne].width = 135
portal[cardOne].left = 20
portal[cardOne].top = 55
portal[cardTwo].width = 135
portal[cardTwo].left = 180
portal[cardTwo].top = 55`],
  ],
  ["layout", { id: "lT20Read" },
    ["portalref", { portal: "t20Title" }],
    ["templateref", { template: "t20Cards", dynamic: "yes" }],
    ["position", {}, "portal[t20Title].width = 340\nwidth = 340\nheight = 100"],
  ],
  ["panel", { id: "pT20Read", name: "Type20 reading", entity: "gT20Read" },
    ["layoutref", { layout: "lT20Read" }],
    ["position", {}, "perform layout[lT20Read].render\nwidth = layout[lT20Read].width\nheight = layout[lT20Read].height"],
  ],
]);
