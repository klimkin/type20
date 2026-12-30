import { program as p } from "type20/core";
import { adjustment, catalog, counter, feat } from "type20/pf1";

const setAmount = p.procedure("T20Case", { amount: "number" }, ({ amount }) => [p.set(p.state.value(),amount)]);
const mode = p.numberField("pAdjust");
const weapon = p.forEachPick("BaseWep",[p.bonus("enhancement",p.each,2)]);
const general = [p.bonus("enhancement",p.child("Attack"),4),p.bonus("enhancement",p.child("Damage"),4)];
const between = { phase: "PostAttr", priority: 18000 } as const;

export default [
  catalog({ name: "Case probe", procedures: [setAmount.definition], records: [
    feat({ id: "fT20Case", name: "AAA Case Control", programs: [p.on("display",[
      setAmount.invoke({ amount: 3 }), p.set(p.state.name,p.format("Control ",p.state.value())),
    ])] }),
  ] }),
  adjustment({ id: "pT20Late", name: "AAA Weapon Timing", inputs: [counter({ min: 0, max: 6, initial: 0 })], effects: [],
    programs: [
      p.on("afterAttributes",[p.when(p.eq(mode,1),[weapon]),p.when(p.atLeast(mode,5),[weapon])]),
      p.on(between,[p.when(p.eq(mode,2),[weapon]),p.when(p.eq(mode,6),general)]),
      p.on("finish",[p.when(p.eq(mode,3),[weapon]),p.when(p.eq(mode,4),general),p.when(p.eq(mode,5),general)]),
      p.on("summary",[
        p.callable("T20Case",{ amount: "number" }).invoke({ amount: 5 }),
        p.set(p.state.name,p.format("Timing ",p.state.value())),
      ]),
      p.on("display",[
        setAmount.invoke({ amount: 3 }),
        p.append(p.textField("livename"),p.format("/",p.state.value())),
      ]),
    ],
  }),
];
export const outputName = "CompanionTiming";
