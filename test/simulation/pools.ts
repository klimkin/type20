import assert from "node:assert/strict";
import { parseXml, readXml, type Element } from "../../tools/xml";
import { compile, companion, type Input } from "type20/herolab";
import { data, session, type Run } from "./reading";
import { chronological, point, schedule } from "./schedule";
import { script, tagFilter } from "./script";
import { checkTag, declaredTags } from "./tags";
import type { Fields } from "./expressions";

export type Tracker = { root: Fields; actions: Fields[]; ui: Fields; labels: Record<string,string>; children: Record<string,Fields>; limits: Fields };

// The host supplies the native caption width before the position script.
// Use a representative width from the Harrowing editor. Layout tests can
// override it to exercise different fonts without simulating font metrics.
const nativeSizes = { heading_width: 72 };

// Resolve clicks by the caption beside the actual table row. Using the
// child's name as the caption would hide misplaced or mis-sorted rows.
function tableRows(doc: Element, layout: Element, child: Element, body: Element) {
  const rows = new Map<string,{ template: Element; label: string }>();
  if (!layout.all("portalref").length) return rows;
  const ui: Fields = {...nativeSizes}, root: Fields = { abValue: 0, Notes: "" };
  script(body.one("position").text,"Position")(root,{ui});
  const captions = body.all("portal").filter(p => p.attr("id").startsWith("row")).map(p => {
    const id = p.attr("id");
    script(p.one("label").one("labeltext").text,"Label",doc.procedures)(root);
    return { left:Number(ui[id+"_left"]),top:Number(ui[id+"_top"]),label:String(root.output).replace(/\{[^}]+\}/g,"") };
  });
  const picks = child.all("bootstrap").map(b => doc.one("thing",{id:b.attr("thing")}));
  const known = declaredTags(picks);
  const bounds: Fields = {};
  script(layout.one("position").text,"Position")({}, {ui:bounds});
  for (const ref of layout.all("portalref")) {
    const id = ref.attr("portal"), table = doc.one("portal",{id}).one("table_fixed");
    const template = doc.one("template",{id:table.attr("showtemplate")});
    assert.equal(table.attr("component"),template.attr("compset") === "InPlay" ? "BaseInPlay" : "Tracker");
    const includes = tagFilter(table.one("list").text, tag => { checkTag(tag,known); return tag; });
    const selected = picks.filter(p => p.attr("compset") === template.attr("compset")
      && includes({fields:{},tags:["thingid."+p.attr("id")]}));
    selected.sort((a,b) => a.attr("name").localeCompare(b.attr("name")));
    const cell: Fields = {};
    script(template.one("position").text,"Position")({}, {ui:cell});
    const left = Number(bounds[id+"_left"]), height = Number(cell.height);
    assert(height > 0 && selected.length*height <= Number(bounds[id+"_height"]), "Clipped table "+id);
    selected.forEach((pick,i) => {
      const top = Number(bounds[id+"_top"])+i*height;
      const nearest = captions.filter(c => c.top >= top && c.top < top+height && c.left < left)
        .sort((a,b) => b.left-a.left)[0];
      assert(nearest,"Missing caption for "+id);
      assert(!rows.has(pick.attr("id")),"Counter appears twice");
      rows.set(pick.attr("id"),{template,label:nearest.label});
    });
  }
  assert.equal(rows.size,picks.length,"Missing counter in table");
  return rows;
}

export function pools(source: string | Input, { prepaid = false, version = "P1", radix = 10 } = {}) {
  const doc = typeof source === "string" ? data(source + ".user") : parseXml(compile(source));
  const entities = typeof source === "string" ? readXml(source + ".aug") : parseXml(compile(companion(source)!));
  const things = doc.all("thing");
  const procedures = doc.procedures;
  const master = things.find(t => t.all("child").length)!;
  const ability = master.all("bootstrap").length ? doc.one("thing",{ compset:"Ability" }) : undefined;
  const child = master.one("child");
  const entity = entities.one("entity",{ id:child.attr("entity") });
  const panel = doc.one("panel",{id:entity.attr("form"),entity:entity.attr("id")});
  const layout = doc.one("layout",{id:panel.one("layoutref").attr("layout")});
  const ref = layout.one("templateref",{dynamic:"yes"});
  const template = doc.one("template",{id:ref.attr("template")});
  const tables = tableRows(doc,layout,child,template);
  type Binding = {id:string;field:string};
  const controls = new Map<string,{max?:Binding;used?:Binding}>();
  const childComponents = new Map<string,string>();
  const childTags = new Map<string,string[]>();
  const children: Record<string,Fields> = {};
  for (const boot of child.all("bootstrap")) {
    const id = boot.attr("thing"), thing = doc.one("thing",{id});
    const row = tables.get(id);
    const rowTemplate = row?.template ?? doc.one("template",{id:layout.one("templateref",{thing:id}).attr("template")});
    const component = thing.attr("compset"), label = row?.label ?? thing.attr("name");
    assert.equal(rowTemplate.attr("compset"),component);
    childComponents.set(id,component);
    childTags.set(id,thing.all("tag").map(t => t.attr("group")+"."+t.attr("tag")));
    // Classic validates portal fields against the template's component set.
    // See the failed InPlay trial in docs/adjustment-storage.md.
    const portal = rowTemplate.one("portal");
    assert.equal(portal.attr("style"),"incrSimple");
    const field = portal.one("incrementer").attr("field");
    const role = field === "trkUser" ? "used" : "max";
    assert.equal(component,role === "used" ? "Tracker" : "InPlay");
    const pair = controls.get(label) ?? {};
    assert(!pair[role],"Duplicate "+role+" on "+label);
    pair[role] = {id,field};
    controls.set(label,pair);
    const defaults = component === "Tracker" ? {trkUser:0,trkMax:0} : {pMode:0,abUserVal:0};
    children[id] = {...defaults,...Object.fromEntries(
      thing.all("fieldval").map(v => [v.attr("field"),Number(v.attr("value"))]))};
  }
  function field(hero: Tracker,label: string,control: "max"|"used",value?: number) {
    const binding = controls.get(label)?.[control];
    assert(binding,"No "+control+" on "+label);
    const data = hero.children[binding.id]!;
    if (value !== undefined) data[binding.field] = value;
    return data[binding.field];
  }
  function useLimit(hero: Tracker, label: string) {
    const row = controls.get(label);
    assert(row?.used, "No Used counter on " + label);
    return hero.limits[row.used.id];
  }
  const position = script(template.one("position").text,"Position");
  const height = Number(/height = (\d+)/.exec(layout.one("position").text)![1]);
  const labels = new Map<string,ReturnType<typeof script>>();
  const buttons = new Map<string, { id: string; trigger: ReturnType<typeof script> }>();
  for (const portal of template.all("portal")) {
    const id = portal.attr("id");
    for (const label of portal.all("label").flatMap(l => l.all("labeltext")))
      labels.set(id,script(label.text,"Label",procedures));
    for (const action of portal.all("action")) {
      if (action.attr("action") === "info") continue;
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
  const jobs = schedule([master,...(ability ? instances.map(() => ability) : [])]);
  // Pathfinder timing.xml, Field trkUser: Bound (User Value). Reading trkMax
  // at the end of a pass hides late changes that Classic has already missed.
  const bound = point("Render",1000);
  const afterBound = jobs.find(job => chronological(job,bound) >= 0);
  function fresh(pDuration = ""): Tracker {
    return { root:{ pDuration,pIsOn:1,pAdjust:0,pMode:0,Notes:"",abUserVal:0 },
      actions:structuredClone(instances),ui:{...nativeSizes},labels:{},children:structuredClone(children),limits:{} };
  }
  function press({root,ui}: Tracker, label: string) {
    const button = buttons.get(label);
    assert(button, "Missing button " + label);
    assert(ui[button.id + "_visible"], "Hidden button " + label);
    trigger({root},label);
  }
  function run({root,actions,ui,labels:captions,children,limits}: Tracker, options: Run = {}) {
    const {context,totals} = session({...options,parent:root,parentComponent:master.attr("compset")});
    const tags = actions.map(() => [...initialTags]);
    const components = new Map(Object.entries(children).map(([id,row]) => [row,childComponents.get(id)!]));
    for (const job of jobs) {
      if (job === afterBound) {
        for (const [id,row] of Object.entries(children))
          if (childComponents.get(id) === "Tracker") limits[id] = row.trkMax!;
      }
      const {index,evaluate} = job;
      if (!index) evaluate(root, { ...context,children,components,childTags });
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
    const bottom = tables.size ? Number(ui.summary_top) : height - 33;
    if (tables.size) assert(bottom + 18 <= height, "Clipped totals");
    const seen = new Set<string>();
    cells.forEach((key,i) => {
      const notes = String(root.Notes);
      const amount = notes.startsWith(version) ? parseInt(notes[2+i]!,radix) : 0;
      assert.equal(!!ui[key+"_visible"],editing || (!damaged && amount > 0),key);
      if (!controls.size) for (const op of ["inc","dec"]) assert.equal(!!ui[op+i+"_visible"],editing);
      if (ui[key+"_visible"]) {
        const top = Number(ui[key+"_top"]), xy = ui[key+"_left"]+","+top;
        assert(!seen.has(xy) && top + 30 <= bottom,xy);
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
  return { fresh,run,press,trigger,cells,field,useLimit };
}
