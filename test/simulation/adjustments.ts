import assert from "node:assert/strict";
import { parseXml } from "../../tools/xml";
import { hero, type Fields, type Options } from "./expressions";
import { script } from "./script";
import { chronological, schedule, timing } from "./schedule";

export function adjustments(xml: string) {
  const doc = parseXml(xml);
  const cache = new Map<string, ReturnType<typeof schedule>>();
  return (id: string, fields: Fields, options: Options = {}, activations: { id: string; fields: Fields }[] = []) => {
    const context = { hero: hero(), tags: [], ...options };
    const ids = [id, ...activations.map(a => a.id)];
    const key = ids.join("/");
    if (!cache.has(key)) cache.set(key, schedule(ids.map(id => doc.one("thing", { id }))));
    for (const { index, evaluate } of cache.get(key)!) {
      if (index) evaluate(activations[index - 1]!.fields, { ...context, parent: fields, parentMenus: context });
      else evaluate(fields, context);
    }
  };
}

export function checkAdjustments(xml: string) {
  const apply = adjustments(xml);
  const bow = { fields: { Bonus: 3, wRanAtk: 12, "wNumAttTbl[0]": 3, livename: "Bow", id: "bow" }, tags: [] };
  const fields = { pIsOn: 0, pAdjust: -2 };
  const options = { chosen: bow, hero: hero(), tags: [] as string[] };
  apply("pTuned",fields,options);
  assert.equal(bow.fields.Bonus,3);
  fields.pIsOn = 1;
  apply("pTuned",fields,options);
  assert.equal(bow.fields.Bonus,1);
  apply("pTuned",fields);
  apply("pT20Volley",fields,options);
  assert.equal(bow.fields.livename,"Bow");
  options.tags.push("fRapidShot");
  for (const key of ["abilActive","abilAct2","off"]) {
    options.hero.abilities.fRapidShot = { abilActive: 0, abilAct2: 0, [key]: 1 };
    apply("pT20Volley",fields,options);
    assert.equal(bow.fields.livename,key === "off" ? "Bow [RS +10/+10/+5/+0H]" : "Bow");
  }
  for (const pIsOn of [0,1]) {
    for (const tags of [[],["xChannel"]]) {
      const h = hero();
      h.sheet.xChannel = 0;
      apply("pT20ChanDC",{ pIsOn,pAdjust: 3 },{ hero: h,tags });
      assert.equal(h.sheet.xChannel,pIsOn && tags.length ? 3 : 0);
    }
    for (const abilActive of [0,1]) {
      const h = hero(), child: Fields = { abilActive, actUser: 4 };
      h.sheet = { Attack: 0, Damage: 0, skBluff: 0, skSenseMot: 0 };
      apply("aDuel",child,{ hero: h, parent: { pIsOn,pSource: "Giants" } });
      assert.deepEqual(Object.values(h.sheet),Array(4).fill(pIsOn && abilActive ? 4 : 0));
      if (pIsOn && abilActive) assert.equal(child.livename,"Against Giants +4");
    }
  }
}

export function checkStacking(xml: string) {
  const apply = adjustments(xml);
  function check(delta: number,...rules: [string,number,number?][]) {
    const h = hero();
    h.sheet.tConcCheck = 10;
    h.casters = [5,7].map(cOverSplRs => ({ fields: { cOverSplRs }, tags: [] }));
    for (const [id,pAdjust,pIsOn = 1] of rules) apply(id,{ pAdjust,pIsOn },{ hero: h });
    assert.equal(h.sheet.tConcCheck,10 + delta);
    assert.deepEqual(h.casters.map(c => c.fields.cOverSplRs),[5 + delta,7 + delta]);
  }
  check(2,["pLuckA",2]);
  check(0,["pLuckA",2,0]);
  check(3,["pLuckA",2],["pLuckB",3]);
  check(3,["pLuckB",3],["pLuckA",2]);
  check(2,["pLuckA",2],["pLuckA",2]);
  check(4,["pLuckA",2],["pMorale",2]);
  check(1,["pUnluck",-2],["pUnluck",-2],["pLuckB",3]);
}

export function granted(requirement: string, tags: readonly string[]) {
  const tag = /^hero#(Custom\.\w+)$/.exec(requirement.trim());
  if (!tag) throw Error("Unsupported grant condition: " + requirement);
  return tags.includes(tag[1]!);
}

export function checkForms(xml: string) {
  const doc = parseXml(xml);
  function transform(id: string, selection?: string, pIsOn = 1) {
    const thing = doc.one("thing",{id}), h = hero();
    const options: Options = { hero: h, tags: [] };
    if (selection) {
      const form = doc.one("thing",{ id: selection });
      const tags = form.all("tag").filter(t => t.attr("group") === "Custom").map(t => "Custom." + t.attr("tag"));
      assert(tags.includes("Custom." + id));
      options.chosen = { fields: { id: selection, name: form.attr("name") }, tags };
    }
    h.armor = ["ArmorCateg.Slows","Ability.iWild","thingid.mNatural"].map(tag =>
      ({ tags: ["EquipType.Armor",tag], fields: { gWeight: 25 } }));
    h.armor.push({ tags: ["EquipType.Shield"],fields: { gWeight: 10 } });
    const fields = { name: thing.attr("name"),pIsOn };
    const grants: Record<string,Record<string,string>[]> = {};
    const events = [...thing.all("eval"),...thing.all("bootstrap").map(b => b.one("containerreq"))];
    for (const { event, label } of events.map(event => ({event,...timing(event)})).sort(chronological)) {
      if (event.tag === "eval") script(event.text,label)(fields,options);
      else if (granted(event.text, h.tags)) {
        const boot = thing.all("bootstrap").find(b => b.children.includes(event))!;
        (grants[boot.attr("thing")] ??= []).push(Object.fromEntries(boot.all("autotag").map(t => [t.attr("group"),t.attr("tag")])));
      }
    }
    return { sheet: h.sheet, grants, armor: h.armor };
  }
  for (const state of [transform("pCustom"),transform("pCustom","tClimb",0)]) {
    assert.deepEqual(state.sheet,{});
    assert.deepEqual(state.grants,{});
    assert.equal(state.armor[0]!.fields.gWeight,25);
  }
  const climb = transform("pCustom","tClimb");
  assert.deepEqual(climb.sheet,{ tSize: 0, tSpeed: 30, aSTR: 2, mNatural: 2, xClimb: 20 });
  const claw = { Value: "2", wMain: "1d3_3" };
  assert.deepEqual(climb.grants.wClaw,[claw]);
  assert.equal(climb.grants.wBite![0]!.wMain,"1d6_5");
  assert(climb.grants.xScent);
  assert.deepEqual(climb.armor.map(a => a.fields.gWeight),[0,25,25,0]);
  assert.deepEqual(climb.armor[0]!.tags,["EquipType.Armor","Helper.PolyMelded"]);
  const agile = transform("pCustom","tAgile");
  assert.equal(agile.sheet.aDEX,2);
  assert.equal(agile.grants.wBite![0]!.wMain,"1d4_4");
  assert(!agile.grants.xScent);
  assert.deepEqual(transform("pCustom","tGlide").grants.wClaw,[claw,claw]);
  assert.deepEqual(transform("pStyles","stQuick").sheet,{ Initiative: 2 });
  assert.deepEqual(transform("pStyles","stSharp").sheet,{ Attack: 1 });
}
