import assert from "node:assert/strict";
import { parseXml, readXml } from "../../tools/xml";
import { compile, companion, type Input } from "type20/herolab";
import { data, session, type Run } from "./reading";
import { schedule } from "./schedule";
import { script } from "./script";
import type { Fields } from "./expressions";

export type Tracker = { root: Fields; actions: Fields[]; ui: Fields; labels: Record<string,string> };

export function pools(source: string | Input, { prepaid = false, version = "P1", radix = 10 } = {}) {
  const doc = typeof source === "string" ? data(source + ".user") : parseXml(compile(source));
  const entities = typeof source === "string" ? readXml(source + ".aug") : parseXml(compile(companion(source)!));
  const things = doc.all("thing");
  const procedures = new Map(doc.all("procedure").map(p => [p.attr("id"), p.text]));
  const master = things.find(t => t.all("child").length)!;
  const ability = master.all("bootstrap").length ? doc.one("thing",{ compset:"Ability" }) : undefined;
  const child = master.one("child");
  assert.equal(child.children.length,0);
  const entity = entities.one("entity",{ id:child.attr("entity") });
  const panel = doc.one("panel",{id:entity.attr("form"),entity:entity.attr("id")});
  const layout = doc.one("layout",{id:panel.one("layoutref").attr("layout")});
  const ref = layout.one("templateref");
  assert.equal(ref.attr("dynamic"),"yes");
  const template = doc.one("template",{id:ref.attr("template")});
  const position = script(template.one("position").text,"Position");
  const height = Number(/height = (\d+)/.exec(layout.one("position").text)![1]);
  const labels = new Map<string,ReturnType<typeof script>>();
  const buttons = new Map<string, { id: string; trigger: ReturnType<typeof script> }>();
  for (const portal of template.all("portal")) {
    const id = portal.attr("id");
    for (const label of portal.all("label").flatMap(l => l.all("labeltext")))
      labels.set(id,script(label.text,"Label"));
    for (const action of portal.all("action")) {
      const label = /^(inc|dec)/.test(id) ? id : action.attr("buttontext");
      if (label === "Reroll") assert(action.attr("confirm").trim());
      buttons.set(label, { id, trigger: script(action.one("trigger").text, "Trigger", procedures) });
    }
  }
  const cells = [...labels.keys()].filter(k => k.startsWith("row")).sort((a,b) => Number(a.slice(3))-Number(b.slice(3)));
  const instances = master.all("bootstrap").map(boot => {
    assert(ability);
    assert.equal(boot.attr("thing"),ability.attr("id"));
    assert.equal(boot.one("containerreq").text,"fieldval:pIsOn <> 0");
    const value = (field: string) => boot.one("assignval",{field}).attr("value");
    return { abilActive:0, abValue2:Number(value("abValue2")), actName:value("actName") };
  }).sort((a,b) => a.abValue2 - b.abValue2);
  instances.forEach((a,i) => assert.equal(a.abValue2,i+1));
  const initialTags = ability?.all("tag").map(t => t.attr("group") + "." + t.attr("tag")) ?? [];
  const jobs = schedule([master,...(ability ? instances.map(() => ability) : [])], undefined, procedures);
  function fresh(pDuration = ""): Tracker {
    return { root:{ pDuration,pIsOn:1,pAdjust:0,pMode:0,Notes:"",abUserVal:0 },
      actions:structuredClone(instances),ui:{},labels:{} };
  }
  function press({root,ui}: Tracker, label: string) {
    const button = buttons.get(label);
    assert(button, "Missing button " + label);
    assert(ui[button.id + "_visible"], "Hidden button " + label);
    trigger({root},label);
  }
  function run({root,actions,ui,labels:captions}: Tracker, options: Run = {}) {
    const {context,totals} = session({...options,parent:root,parentComponent:master.attr("compset")});
    const tags = actions.map(() => [...initialTags]);
    for (const {index,evaluate} of jobs) {
      if (!index) evaluate(root, context);
      else if (root.pIsOn) evaluate(actions[index-1]!, { ...context, tags: tags[index-1]! });
    }
    for (const [i,a] of actions.entries()) {
      if (!root.pIsOn) a.abilActive = 0;
      const active = tags[i]!.includes("User.Activation");
      assert.equal(active, tags[i]!.includes("Helper.ShowSpec"), "Incomplete activation tags");
      a.shown = Number(!!root.pIsOn && active);
      if (!a.shown) continue;
      const title = String(a.livename), match = /\((\d+)\/(\d+)\)$/.exec(title);
      const minimum = prepaid && a.abilActive ? 0 : 1;
      assert(match && Number(match[1]) >= minimum && Number(match[1]) <= Number(match[2]) && Number(match[2]) > 0,title);
      assert.doesNotMatch(title,/\b(ON|OFF|READY|ACTIVE|SPENT|ONGOING|PAUSED)\b/);
    }
    position(root,{ui});
    for (const [key,render] of labels) {
      delete root.output;
      render(root);
      captions[key] = String(root.output ?? "");
    }
    const damaged = root.abText2 === "Check saved data before editing.";
    // A compact editor without an edit toggle keeps its buttons visible
    // even on damaged data. The button scripts still protect the save.
    const editing = !("edit_visible" in ui) || (!damaged && !!root.pAdjust);
    const seen = new Set<string>();
    cells.forEach((key,i) => {
      const notes = String(root.Notes);
      const amount = notes.startsWith(version) ? parseInt(notes[2+i]!,radix) : 0;
      assert.equal(!!ui[key+"_visible"],editing || (!damaged && amount > 0),key);
      for (const op of ["inc","dec"]) assert.equal(!!ui[op+i+"_visible"],editing);
      if (ui[key+"_visible"]) {
        const top = Number(ui[key+"_top"]), xy = ui[key+"_left"]+","+top;
        assert(!seen.has(xy) && top + 30 <= height - 33,xy);
        seen.add(xy);
      }
    });
    return totals();
  }
  // A stale editor can deliver a click after the backing data changed.
  function trigger({root}: Pick<Tracker,"root">,label: string) {
    const button = buttons.get(label);
    assert(button,"Missing button "+label);
    button.trigger(root,{parent:root});
  }
  return { fresh,run,press,trigger,cells };
}
