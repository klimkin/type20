import { program as p } from "type20/core";
import { checks, components, drawNative, effectPools, luck, spellAdjustment } from "type20/pf1";

const encounter = drawNative({
  source: components.races,from: "definitions",count: 3,replacement: false,
  filter: p.matchAll(
    p.matchAny(p.tagged("HasType","tpAnimal"),p.tagged("HasType","tpMagBeast")),
    p.without("component","BaseComp"),p.without("Helper","Obsolete"),
  ),
  observe: (race,index) => [p.debug(p.format("Wild watch ",index," ",p.recordId(race)," ",p.textField("name",race)))],
});

export default spellAdjustment({
  id: "pWildWatch",source: { name: "Wild watch" },
  layout: effectPools("Wild",{
    title: "Wild watch",reroll: true,
    instructions: "Draw three different creatures. Animals grant Reflex and magical beasts grant Will.",
  }),
  onAdd: encounter.classify([{
    when: race => p.present(p.tagValue(race,"HasType","tpAnimal")),
    row: { target: checks.reflex,effect: luck(1).consumable() },
  }],{ target: checks.will,effect: luck(1).consumable() }),
  endWhen: "manual",
});
