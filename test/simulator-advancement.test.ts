import { expect, test } from "bun:test";
import { catalog, classes, classFeat, feat, hasFeat, metamagicFeat, prerequisite } from "type20/pf1";
import { createSimulator, type Build, type Entry, type Level } from "type20/simulator";
import { coreProgression } from "type20/simulator/core";
import { buildCatalog } from "type20/simulator/build";

const first = feat({ id: "fFirst", name: "First" });
const second = feat({ id: "fSecond", name: "Second", requirements: [prerequisite("Requires First", hasFeat(first))] });
const echo = metamagicFeat({ id: "fEcho", name: "Echo",
  modifier: { id: "mmEcho", label: "Echo", slotIncrease: 2, castingClass: classes.druid } });
const rules = buildCatalog("training", catalog({ name: "Training", records: [
  first, second, ...classFeat({ id: "mEcho", classes: [classes.rogue, classes.cleric], feat: echo }),
] }));
const engine = createSimulator({ ...rules, progression: { ...coreProgression, featCategories: { combatFeat: ["fSecond"] } } });
const fighter: Level = { class: "Fighter", benefit: "hp", ranks: ["skClimb", "skSwim"],
  choices: { feat: ["fFirst"], combatFeat: ["fSecond"] } };
const scores = { aSTR: 10, aDEX: 10, aCON: 14, aINT: 10, aWIS: 10, aCHA: 10 };
const build: Build = { scores, favored: "Fighter", levels: [fighter], speed: 30 };
const run = (...levels: Level[]) => engine.evaluate({ build: { ...build, levels }, entries: [] });

// Core Rulebook, Humans (Bonus Feat, Skilled) and Warrior class table.
test("a human gets an extra feat at first level and one rank at every level", () => {
  const ranks = ["skClimb","skSwim","skRide"];
  const levels = [{ class: "Warrior", ranks, choices: { feat: ["fFirst","fSecond"] } },
    { class: "Warrior", ranks, roll: 4 }, { class: "Fighter", roll: 5 }];
  const train = (races: string[]) => engine.evaluate({ build: { scores, speed: 30, levels, races }, entries: [] }).advancement!;
  for (const races of [["rHuman"],["rHuman","rHuman"]]) {
    const human = train(races);
    expect(human.issues).toEqual([]);
    expect(human.choices.feat).toEqual(["fFirst","fSecond"]);
    expect(human.history.map(row => [row.ranks,row.budget])).toEqual([
      [3,{ feat: 2 }],[3,{}],[3,{ feat: 1, combatFeat: 1 }],
    ]);
  }
  const other = train([]);
  expect(other.history[0]).toMatchObject({ ranks: 2, budget: { feat: 1 } });
  expect(other.issues.map(issue => issue.field)).toEqual(["ranks","feat","ranks"]);
});

// Core Rulebook, Acquiring Skills and Permanent Bonuses to Intelligence.
// Warrior gets max(1, 2 + Int modifier) before the human rank.
test("raising Intelligence from 7 to 8 leaves the minimum unchanged for earlier levels", () => {
  const level = { class: "Warrior", roll: 4 };
  const levels: Level[] = [level, level, level, { ...level, increase: "aINT" }];
  for (const races of [[],["rHuman"]]) {
    const result = engine.evaluate({ build: { scores: { ...scores, aINT: 7 }, speed: 30, levels, races }, entries: [] });
    expect(result.advancement!.ranks).toBe(races.length ? 8 : 4);
    expect(result.advancement!.history[3]).toMatchObject({ ranks: races.length ? 2 : 1, intelligence: 8 });
  }
});

// Core Rulebook, Character Advancement, Favored Class, Fighter and Acquiring Skills.
test("B1 first Hit Die, favored class alternative and per-skill cap", () => {
  const result = run(fighter).advancement!;
  expect(result).toMatchObject({ hitDice: 1, hp: 13, ranks: 2, issues: [], outstanding: [] });
  expect(result.history[0]!.budget).toEqual({ feat: 1, combatFeat: 1 });
  const other = run({ ...fighter, benefit: "rank", ranks: ["skClimb","skClimb","skSwim"] }).advancement!;
  expect(other).toMatchObject({ hp: 12, ranks: 3, issues: [{ level: 1, id: "skClimb" }] });
  expect(other.outstanding).toEqual([{ level: 1, field: "ranks", remaining: 1 }]);
});

// Core Fighter table row 5 and Rogue row 3, multiclass saves add independently.
test("B2 class skills overlap once, while increases use total level", () => {
  const result = run(fighter, ...Array<Level>(4).fill({ class: "Fighter", roll: 4 }),
    ...Array<Level>(3).fill({ class: "Rogue", roll: 3 }));
  expect(result.advancement).toMatchObject({ hitDice: 8, bab: 7, attacks: [7,2],
    saves: { svFort: 5, svRef: 4, svWill: 2 }, features: { sneakAttack: 2 } });
  expect(result.totals.skClimb!.value).toBe(4);
  expect(result.advancement!.outstanding.filter(x => x.field === "increase").map(x => x.level)).toEqual([4,8]);
});

// The second feat's own prerequisite is checked when the choice is made.
test("B3 preview identifies the dependent level without rerolling, spending or changing gear", () => {
  const levels: Level[] = [{ ...fighter, choices: { feat: ["fFirst"] } },
    { class: "Fighter", roll: 6, benefit: "hp", choices: { combatFeat: ["fSecond"] } }];
  const request = { build: { ...build, levels }, entries: [], resources: [{ id: "item", maximum: 2, spent: 1 }] };
  const snapshot = JSON.stringify(request);
  const bad = engine.preview(request, { ...build, levels: [{ class: "Fighter" }, levels[1]!] });
  expect(bad.issues).toContainEqual({ level: 2, field: "combatFeat", id: "fSecond", message: "Requires First" });
  expect(bad.proposed.entries.fSecond).toBeUndefined();
  const good = engine.preview(request, request.build);
  expect(good.issues).toEqual([]);
  expect(good.proposed.advancement!.history[1]!.roll).toBe(6);
  expect(good.proposed).toEqual(engine.evaluate(request));
  expect(JSON.stringify(request)).toBe(snapshot);
});

// Core Rulebook, Feats. First can only be learned once. Second requires
// First, including when Pack granted it at level one.
test("a later sheet collision cannot erase a learned prerequisite or its grants", () => {
  const pack = feat({id:"fPack",name:"Pack",grants:["fFirst"]});
  const api = createSimulator({...buildCatalog("history",catalog({name:"Training",records:[first,second,pack]})),
    progression:coreProgression});
  for (const compatibility of ["pathfinder","heroLab"] as const) for (const id of ["fFirst","fPack"]) {
    for (const permanentFromLevel of [2,3]) for (const name of [{},{instance:id}]) {
      const entries = [{id,permanentFromLevel,...name}];
      const train = (next:string) => api.evaluate({compatibility,entries,build:{scores,speed:30,levels:[
        {class:"Warrior",choices:{feat:[id]}},{class:"Warrior",roll:4},{class:"Warrior",roll:4,choices:{feat:[next]}},
      ]}});
      const valid = train("fSecond");
      expect(valid.diagnostics.some(d => d.message === "Duplicate instance ID")).toBe(true);
      expect(valid.advancement!.issues).toEqual([]);
      expect(valid.advancement!.choices.feat).toEqual([id,"fSecond"]);
      const duplicate = train("fFirst").advancement!;
      expect(duplicate.issues).toContainEqual({level:3,field:"feat",id:"fFirst",message:"Missing, automatic or duplicate feat"});
      expect(duplicate.choices.feat).toEqual([id]);
      expect(duplicate.outstanding).toContainEqual({level:3,field:"feat",remaining:1});
    }
  }
});

// Second requires First. Class Training and Pack each grant First.
// The Core feat rules prohibit selecting an already acquired feat twice.
test("earlier explicit feats and automatic class grants survive colliding sources", () => {
  const other = feat({id:"fOther",name:"Other"});
  const pack = feat({id:"fPack",name:"Pack",grants:["fFirst"]});
  const training = classFeat({id:"mFirst",classes:[classes.rogue],feat:first});
  const make = (automatic:boolean) => createSimulator({...buildCatalog("training",catalog({name:"Training",
    records:[other,pack,second,...(automatic ? training : [first])]})),progression:coreProgression});
  const plain = make(false), automatic = make(true);
  const conflict = {id:"fOther",instance:"fFirst",permanentFromLevel:2};
  const mechanics = {id:"mFirst",permanentFromLevel:2};
  function check(classes:string[], entries:Entry[], initial:string[] = [], rule?:string) {
    const api = classes.includes("Rogue") ? automatic : plain;
    const items = rule ? [{id:"ring",instance:"fFirst",location:"equipped" as const,weight:0,rule,permanentFromLevel:2}] : [];
    function learn(next:string) {
      const levels = classes.map((id,i) => ({class:id,roll:4,choices:{feat:i === 0 ? initial : i === 2 ? [next] : []}}));
      return api.evaluate({entries,equipment:{size:"medium",items},build:{scores,speed:30,levels}}).advancement!;
    }
    const valid = learn("fSecond");
    expect(valid.choices.feat).toEqual([...initial,"fSecond"]);
    expect(valid.issues.filter(i => i.field === "feat")).toEqual([]);
    const repeat = learn("fFirst");
    expect(repeat.choices.feat ?? []).toEqual(initial);
    expect(repeat.issues).toContainEqual({level:3,field:"feat",id:"fFirst",message:"Missing, automatic or duplicate feat"});
  }
  for (const levels of [["Rogue","Rogue","Rogue"],["Warrior","Rogue","Rogue"]]) {
    check(levels,[conflict]);
    check(levels,[mechanics]);
    check(levels,[mechanics],["fOther"]);
    check(levels,[mechanics,{id:"fOther",permanentFromLevel:2}],["fOther"]);
    check(levels,[],[],"fOther");
  }
  const levels = ["Warrior","Warrior","Warrior"];
  for (const id of ["fFirst","fPack"]) {
    check(levels,[{id,permanentFromLevel:1},{id,permanentFromLevel:2}]);
    check(levels,[conflict],[id]);
    check(levels,[],[id],"fOther");
  }
  check(levels,[{id:"fFirst",permanentFromLevel:1}],[],"fFirst");
  check(levels,[{id:"fPack",instance:"other",fields:{pIsOn:0},permanentFromLevel:2}],["fPack"]);
});

// Pack is automatic for rogues. Its grant First is an ordinary feat
// a warrior can select. Second requires First, regardless of its source.
test("a nested class grant reserves an ordinary feat even when gear also supplies it", () => {
  const pack = feat({id:"fPack",name:"Pack",grants:["fFirst"]});
  const api = createSimulator({...buildCatalog("training",catalog({name:"Training",records:[
    first,second,feat({id:"fOther",name:"Other"}),...classFeat({id:"mPack",classes:[classes.rogue],feat:pack}),
  ]})),progression:coreProgression});
  function train(next:string, source:"class" | "both" | "neither") {
    const career = source === "neither" ? "Warrior" : "Rogue";
    const items = source === "both" ? [{id:"ring",instance:"ring",location:"equipped" as const,
      weight:0,rule:"fFirst",permanentFromLevel:1}] : [];
    const entries = source === "neither" ? [] :
      [{id:"fOther",instance:"fFirst",permanentFromLevel:source === "both" ? 1 : 2}];
    return api.evaluate({entries,equipment:{size:"medium",items},build:{scores,speed:30,levels:[
      {class:"Warrior"},{class:career,roll:4},{class:career,roll:4,choices:{feat:[next]}},
    ]}}).advancement!;
  }
  expect(train("fFirst","neither").choices.feat).toEqual(["fFirst"]);
  expect(train("fSecond","neither").issues.map(i => i.message)).toEqual(["Requires First"]);
  for (const source of ["class","both"] as const) {
    const repeat = train("fFirst",source);
    expect(repeat.choices.feat).toBeUndefined();
    expect(repeat.issues).toContainEqual({level:3,field:"feat",id:"fFirst",message:"Missing, automatic or duplicate feat"});
    const valid = train("fSecond",source);
    expect(valid.choices.feat).toEqual(["fSecond"]);
    expect(valid.issues.map(i => [i.level,i.field])).toEqual(source === "class" ? [[2,"scores"],[3,"scores"]] : []);
  }
});

// docs/metamagic.md. Eligibility follows the spell carrier independently of class membership.
test("B4 two sources grant one feat without consuming a slot", () => {
  for (const ids of [["Rogue","Cleric"], ["Cleric"], ["Rogue"], ["Fighter"]]) {
    const levels = ids.map(id => ({ class: id, roll: 3 }));
    const request = { build: { ...build, levels }, entries: [] };
    const result = engine.evaluate(request);
    expect(result.advancement!.outstanding.some(x => x.field === "feat")).toBe(true);
    const owns = ids[0] !== "Fighter";
    expect(Object.values(result.entries).filter(pick => pick.id === "fEcho")).toHaveLength(Number(owns));
    expect(engine.metamagic(request, "mmEcho", classes.druid.id).reasons.length).toBe(owns ? 0 : 1);
    expect(engine.metamagic(request, "mmEcho", classes.cleric.id).reasons).toContain("Prepare this spell as a druid.");
  }
});
