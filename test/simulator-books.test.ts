import { expect, test } from "bun:test";
import { program as p } from "type20/core";
import { createSimulator, type Caster, type Preparation } from "type20/simulator";
import { catalog, classes, metamagicFeat } from "type20/pf1";
import { coreProgression,coreSpells } from "type20/simulator/core";
import { buildRulesPackage } from "type20/simulator/build";

const feats = catalog({ name:"Modifiers",records:[
  metamagicFeat({id:"fRange",name:"Range",modifier:{id:"mmRange",label:"Range",slotIncrease:1,excludePersonal:true}}),
  metamagicFeat({id:"fHigh",name:"Heighten one",modifier:{id:"mmHigh",label:"High",slotIncrease:1}}),
  metamagicFeat({id:"fLong",name:"Extend",modifier:{id:"mmLong",label:"Long",slotIncrease:1}}),
  metamagicFeat({id:"fOnly",name:"Only",modifier:{id:"mmOnly",label:"Only",slotIncrease:1,
    castingClass:classes.wizard,excludeDurations:["instantaneous"]}}),
] });
const api = createSimulator(buildRulesPackage({ revision:"books",progression:coreProgression,
  metamagicEffects:{mmHigh:"heighten",mmLong:"extend"},
  spells:{ ...coreSpells,shield:{school:"abjuration",levels:{Wizard:1},tags:["sRange.Personal"]},
    jump:{school:"transmutation",levels:{Wizard:1}},grease:{school:"conjuration",levels:{Wizard:1}},
    alarm:{school:"abjuration",levels:{Wizard:1}},blur:{school:"illusion",levels:{Wizard:2}} } },feats));
const pc = {character:{scores:{aINT:12},classes:{Wizard:3}},entries:[{id:"fRange"},{id:"fHigh"},{id:"fLong"},{id:"fOnly"}]};
const book = { id:"first",spells:[],pages:100,accessible:true };
const wizard: Caster = { id:"mage",class:"Wizard",school:"universalist",preparations:[],books:[book] };
const mage = api.spells(pc,wizard);
const batch = { 1:["jump","shield","grease","alarm"],2:["obscuringMist","protectionFromEvil"],3:["scorchingRay","blur"] };
const ward: Preparation = { id:"ward",spell:"protectionFromEvil",slots:["1:1"] };
const later = { mode:"later",minutes:60,quiet:true } as const;

// Core Rulebook, Wizard, Spellbooks and Spells Gained at a New Level.
test("starting Intelligence, cantrips and earned levels constrain free selections", () => {
  const result = mage.learn(book.id,batch);
  expect(result.outstanding).toEqual([]);
  expect(result.proposed!.books![0]!.spells).toEqual(["light","readMagic",...batch[1],...batch[2],...batch[3]]);
  expect(api.spells(pc,result.proposed!).learn(book.id,{ 1:batch[1] }).proposed).toBeUndefined();
  for (const bad of [{ 1:["jump"] },{ 2:["blur","grease"] },{ 3:["haste","blur"] },
    { 2:["jump","jump"] },{ 4:batch[3] }]) expect(mage.learn(book.id,bad).proposed).toBeUndefined();
  const short = api.spells(pc,{ ...wizard,books:[{...book,pages:11}] });
  expect(short.learn(book.id,batch).reasons).toContain("Insufficient pages");
  const specialist = api.spells(pc,{ ...wizard,school:"divination",opposition:["evocation","illusion"] });
  expect(specialist.learn(book.id,{1:batch[1]}).proposed!.books![0]!.spells).not.toContain("light");
  expect(book.spells).toEqual([]);
});

// Core Rulebook, Wizard. A level must allow each spell when the choice is earned.
test("learning observes historical Intelligence, current overrides and previously claimed spells", () => {
  const build = {scores:{aSTR:10,aDEX:10,aCON:10,aINT:11,aWIS:10,aCHA:10},speed:30,
    levels:Array.from({length:5},(_,i) => ({class:"Wizard",roll:3,...(i===3 && {increase:"aINT" as const})}))};
  const request = {build,entries:[]};
  const laterFighter = { ...build,levels:[...build.levels.slice(0,3),{class:"Fighter",roll:5,increase:"aINT" as const}] };
  for (const caster of [wizard,{ ...wizard,capacityScores:{aINT:16} }]) {
    const after = api.spells({build:laterFighter,entries:[]},caster);
    expect(after.learn(book.id,{3:batch[3]}).proposed).toBeUndefined();
  }
  const student = api.spells(request,{ ...wizard,capacityScores:{aINT:16} });
  expect(student.learn(book.id,{3:batch[3]}).proposed).toBeUndefined();
  expect(student.learn(book.id,{5:["haste","blur"]}).reasons).toEqual([]);
  expect(api.spells(request,wizard).learn(book.id,{5:["haste","blur"]}).proposed).toBeUndefined();
  expect(mage.learn(book.id,{1:["light","alarm","shield","jump"]}).reasons).toContain("light is ineligible at wizard level 1");
  const lost = api.spells(pc,{ ...wizard,learned:{1:batch[1]} });
  expect(lost.learn(book.id,{2:["alarm","obscuringMist"]}).reasons).toContain("Already learned alarm");
});

// Core Rulebook, Arcane Magical Writings, Borrowed Spellbooks, Replacing and Copying Spellbooks.
test("book study preserves the original, borrowing needs a known spell, replacement spends it", () => {
  const loan = { ...book,id:"loan",borrowed:true,spells:[ward.spell,"blur"] };
  const lost = { ...book,id:"lost",accessible:false,spells:[ward.spell] };
  const reader = api.spells(pc,{ ...wizard,books:[book,loan,lost] });
  const source = { kind:"book" as const,id:loan.id,spell:"blur",deciphered:true };
  expect(reader.copy(book.id,source,false)).toMatchObject({ retryDays:7,dc:17 });
  const copied = reader.copy(book.id,source,true);
  expect(copied).toMatchObject({ pages:2,gp:40,writeMinutes:120,proposed:{ book:{spells:["blur"]} } });
  expect(copied.proposed!.removeFromScroll).toBeUndefined();
  expect(reader.copy(book.id,{...source,deciphered:false},true).proposed).toBeUndefined();
  expect(loan.spells).toEqual([ward.spell,"blur"]);
  expect(reader.copy(loan.id,source,true).proposed).toBeUndefined();
  expect(reader.copy(book.id,{...source,spell:"jump"},true).proposed).toBeUndefined();
  const absent = api.spells(pc,{ ...wizard,books:[book,lost,{...loan,accessible:false}] });
  expect(absent.copy(book.id,source,true).proposed).toBeUndefined();
  expect(absent.borrow(loan.id,ward.spell,true,true).available).toBe(false);
  expect(reader.borrow(loan.id,ward.spell,false,true).available).toBe(false);
  expect(reader.borrow(loan.id,ward.spell,true,false).retry).toBe("nextDay");
  expect(reader.borrow(loan.id,"jump",true,true).available).toBe(false);
  expect(reader.borrow(loan.id,"blur",true,true).available).toBe(false);
  expect(reader.borrow(loan.id,ward.spell,true,true)).toMatchObject({available:true,dc:16,decipherDC:21});
  expect(reader.prepare([ward],later).proposed).toBeUndefined();
  const borrowed = { ...ward,borrowed:{book:loan.id,deciphered:true,passed:true} };
  const ready = reader.prepare([borrowed],later).proposed!;
  expect(api.spells(pc,ready).replace(book.id,"ward")).toMatchObject({ gp:10,writeMinutes:60,
    proposed:{ preparations:[{spent:true}],books:[{...book,spells:[ward.spell]},loan,lost] } });
});

// Core Rulebook, Replacing and Copying Spellbooks. Duplicating a known volume halves time and cost.
test("owned copies require no check, replacement requires a valid free preparation", () => {
  const spells = ["haste"];
  const source = {id:"known",kind:"book" as const,spell:"haste"};
  const volume = {...book,id:source.id,spells};
  const books = [book,volume];
  const reader = api.spells(pc,{ ...wizard,books });
  const copy = reader.copy(book.id,source,false);
  expect(copy).toMatchObject({ writeMinutes:90,gp:45,pages:3,proposed:{ book:{ spells } } });
  expect(copy.dc).toBeUndefined();
  const specialist = api.spells(pc,{ ...wizard,school:"transmutation",opposition:["evocation","illusion"],
    books:[book,{...volume,borrowed:true}] });
  expect(specialist.copy(book.id,{...source,deciphered:true},true).specialtyBonus).toBe(2);
  for (const preparations of [[{...ward,spent:true}],[{...ward,spell:"haste",slots:["3:1"]}],
      [ward,{...ward,id:"also",spent:true}]]) {
    expect(api.spells(pc,{ ...wizard,preparations }).replace(book.id,ward.id).proposed).toBeUndefined();
  }
  const high = { ...pc,character:{ classes:{Wizard:8},scores:{aINT:16} } };
  const eye = { ...wizard,actor:"pc",preparations:[{ ...ward,spell:"arcaneEye",slots:["4:1"] }] };
  const pending = api.spells(high,eye).cast({ instance:"eye",targets:["pc"],via:{kind:"prepared",id:"ward"} }).pending!;
  const busy = api.spells({ ...high,timeline:{pending,effects:[],target:"pc"} },eye);
  expect(busy.replace(book.id,"ward").proposed).toBeUndefined();
  const picks = [{ ...ward,id:"fresh" }];
  const loaded = {...eye,books:[{ ...book,spells:[ward.spell] }]};
  const user = { ...high,character:{classes:{ Wizard:8,Cleric:1 },scores:{aINT:16,aWIS:14}} };
  const priest: Caster = { id:"priest",class:"Cleric",actor:"pc",preparations:[] };
  // Core Rulebook, Casting Time. The actor is occupied even if the spell came from a scroll.
  for (const costs of [pending.costs,[{ kind:"scroll" as const,source:"item",id:"item" }]]) {
    const request = {...user,timeline:{target:"pc",effects:[],pending:{...pending,costs}}};
    for (const caster of [loaded,priest]) {
      const here = api.spells(request,caster).prepare(picks,later);
      expect(here.reasons).toEqual(["Resolve pending cast before preparation"]);
      expect(here.proposed).toBeUndefined();
      expect(api.spells(request,{...caster,actor:"ally"}).prepare(picks,later).reasons).toEqual([]);
    }
  }
  // Core Rulebook, Dying. Character creation choices remain independent of turn actions.
  const hurt = api.spells({ ...user,health:{hp:-3,maximum:30,constitution:10} },{...eye,books:[book,volume]});
  expect(hurt.prepare([{ ...ward,id:"ray",spell:"haste",slots:["3:1"] }],later).reasons).toEqual(["Cannot act while dying"]);
  expect(hurt.copy(book.id,source,true).proposed).toBeUndefined();
  expect(hurt.replace(book.id,"ward").proposed).toBeUndefined();
});

// Core Rulebook, Casting Time. The slot belongs to the caster even when viewing another actor.
test("switching the timeline target never releases a committed preparation", () => {
  const caster = {...wizard,preparations:[ward]};
  const pending = {actor:"pc",instance:"use",remaining:1,effects:[],
    costs:[{kind:"slot" as const,source:caster.id,id:ward.id}]};
  const user = {...pc,timeline:{pending,target:"ally",effects:[]}};
  const ready = api.spells(user,caster);
  const attempt = {instance:"cast",targets:["pc"],via:{kind:"prepared" as const,id:ward.id}};
  expect(ready.cast(attempt).reasons).toContain("Preparation reserved for pending cast");
  expect(ready.cast(attempt).costs).toEqual([]);
  expect(ready.replace(book.id,ward.id).proposed).toBeUndefined();
  expect(ready.prepare([],{mode:"daily",minutes:60,quiet:true,recent:[],abandon:[ward.id],
    rest:{minutes:480,interruptions:0,uninterrupted:480}}).reasons).toContain("Preparation reserved for pending cast");
  const ally = api.spells(user,{...caster,id:"other"});
  expect(ally.cast(attempt).available).toBe(true);
  expect(ally.replace(book.id,ward.id).reasons).toEqual([]);
});

// Core Rulebook, Wizard Arcane Bond, spell completion and spell trigger items.
// A pending Arcane Eye reserves its cost until completion or interruption.
test("a pending bond follows its wizard and a pending charge follows the item", () => {
  const user = { character:{classes:{Wizard:8},scores:{aINT:18}},entries:[] };
  const owner = {...wizard,bond:"object" as const,books:[book,{...book,id:"known",spells:["arcaneEye"]}]};
  const actor = api.spells({...user,timeline:{target:"pc",effects:[]}},owner);
  const target = {instance:"eye",targets:["pc"]};
  const bond = {...target,via:{kind:"bond" as const,spell:"arcaneEye"}};
  const pending = actor.cast(bond).pending!;
  const ally = {...user,timeline:{target:"ally",effects:[],pending}};
  expect(api.spells(ally,owner).cast(bond).reasons).toEqual(["Bond reserved for pending cast"]);
  expect(api.spells(ally,{...owner,id:"other"}).cast(bond).available).toBe(true);
  const build = (bond:string) => ({speed:30,scores:{aINT:18,aDEX:10,aCON:10,aSTR:10,aCHA:10,aWIS:10},
    levels:Array.from({length:8},(_,i) => ({class:"Wizard",roll:4,...(!i && {choices:{bond:[bond]}})}))});
  const problems = (casters:Caster[],choice:string,target = "pc") =>
    api.preview({...ally,timeline:{...ally.timeline,target},casters},build(choice))
    .conflicts.filter(c => c.id === owner.id);
  expect(problems([owner],"object")).toEqual([]);
  expect(problems([owner],"familiar").map(c => c.field)).toEqual(["bond"]);
  expect(problems([],"object").map(c => c.field)).toEqual(["bond"]);
  expect(problems([{...owner,bondSpent:true}],"object").map(c => c.field)).toEqual(["bond"]);
  expect(problems([{...owner,class:"Cleric"}],"object").map(c => c.field)).toContain("bond");
  expect(problems([{...owner,actor:"pc"}],"familiar","ally")).toEqual([]);
  expect(problems([],"familiar","ally")).toEqual([]);
  expect(problems([{...owner,actor:"ally"}],"object").map(c => c.field)).toEqual(["bond"]);
  // Legacy saves omit the pending actor. Preview checks the caster's
  // build when known, and reports missing casters (docs/simulator.md).
  const mine = {...owner,actor:"pc"};
  const theirs = {...owner,actor:"ally",id:"other",preparations:[ward]};
  expect(api.preview({...user,casters:[mine,theirs]},build("object")).casters.map(c => c.id))
    .toEqual([mine.id,theirs.id]);
  const legacy = {instance:"use",remaining:1,effects:[],
    costs:[{kind:"slot" as const,source:theirs.id,id:ward.id}]};
  const slots = (casters:Caster[],target = "pc") =>
    api.preview({...user,casters,timeline:{pending:legacy,target,effects:[]}},build("object"))
      .conflicts.filter(c => c.id === theirs.id && c.message.includes("original preparation"));
  expect(slots([mine,theirs])).toEqual([]);
  expect(slots([mine])).toHaveLength(1);
  expect(slots([mine,{...theirs,preparations:[]}],"ally")).toHaveLength(1);
  expect(slots([mine,theirs],"ally")).toEqual([]);
  // Preview contract (docs/simulator.md). Only preparations and bonds
  // need a caster record. Spell completion and trigger charges belong to the device.
  for (const kind of ["slot","bond","scroll","wand"] as const) {
    const pending = {...legacy,costs:[{kind,source:theirs.id,id:"use"}]};
    const preview = api.preview({...user,casters:[],timeline:{target:"pc",effects:[],pending}},build("object"));
    expect(preview.conflicts.some(c => c.id === theirs.id)).toBe(kind === "slot" || kind === "bond");
  }
  for (const kind of ["scroll","wand"] as const) {
    const item = {id:"device",kind,spell:"arcaneEye",tradition:"Wizard" as const,casterLevel:7,charges:1,deciphered:true};
    const use = {...target,via:{kind:"item" as const,item}};
    const pending = actor.cast(use).pending!;
    const view = {...user,timeline:{target:"ally",effects:[],pending}};
    const other = api.spells(view,{...wizard,id:"other"});
    expect(other.cast(use)).toMatchObject({available:false,costs:[],reasons:["Item reserved for pending cast"]});
    expect(api.activate(view,item,target).reasons).toContain("Item reserved for pending cast");
    const otherKind = kind === "wand" ? "scroll" : "wand";
    expect(other.cast({...use,via:{kind:"item",item:{...item,kind:otherKind}}}).available).toBe(true);
    for (const change of [{charges:2},{id:"different"}])
      expect(other.cast({...use,via:{kind:"item",item:{...item,...change}}}).available).toBe(true);
    if (kind === "scroll") expect(other.copy(book.id,item,true).reasons).toEqual(["Item reserved for pending cast"]);
  }
});

// docs/simulator.md, Books. Learning is a build choice, studying needs an available actor.
test("book work respects incapacitation and pending casts without duplicating reasons", () => {
  const loan = {...book,id:"loan",borrowed:true,spells:[ward.spell,"blur"]};
  const books = [book,loan,{...book,id:"lost",accessible:false,spells:[ward.spell]}];
  const pick = {...ward,borrowed:{book:loan.id,deciphered:true,passed:true}};
  const pending = {actor:"pc",instance:"eye",remaining:1,effects:[],costs:[]};
  for (const state of [{timeline:{pending,target:"pc",effects:[]}}, {health:{hp:-3,maximum:12,constitution:10}}]) {
    const reader = api.spells({...pc,...state},{...wizard,books});
    expect(reader.prepare([pick],later).reasons).toEqual([
      state.timeline ? "Resolve pending cast before preparation" : "Cannot act while dying",
    ]);
    expect(reader.borrow(loan.id,ward.spell,true,true).available).toBe(false);
    expect(reader.copy(book.id,{kind:"book",id:loan.id,spell:"blur",deciphered:true},true).proposed).toBeUndefined();
    expect(reader.learn(book.id,{2:["jump","grease"]}).reasons).toEqual([]);
  }
});

// docs/metamagic.md. This trial excludes instantaneous and non-wizard spells.
test("caster, range, duration, duplication, bond and ability constraints survive compilation", () => {
  const user = { ...pc,character:{ scores:{ aINT:16,aWIS:16 },classes:{ Wizard:5,Cleric:5 } } };
  const use = (spell:string,...metamagic:string[]) => ({ ...ward,spell,slots:["3:1"],metamagic });
  for (const tag of ["sRange.personal","sDuration.instant","sRange.?"]) {
    const spells = { ...coreSpells,trial:{ ...coreSpells.readMagic!,tags:[tag] } };
    expect(() => buildRulesPackage({ revision:"tags",spells })).toThrow(/Unknown spell tag/);
    expect(api.metamagic(user,"mmRange","cHelpWiz",[tag]).reasons.join()).toContain("Unknown spell tag");
  }
  const issues = (pick:Preparation) => api.spells(user,{ ...wizard,extend:true,preparations:[pick] }).preparationIssues;
  expect(issues(use(ward.spell,"mmOnly"))).toEqual([]);
  expect(issues(use("scorchingRay","mmOnly"))[0]!.reasons).toContain("Cannot modify instantaneous spells.");
  expect(issues(use("jump","mmOnly"))[0]!.reasons).toContain("Missing spell metadata: sDuration");
  expect(issues(use("readMagic","mmRange"))[0]!.reasons).toContain("Cannot modify a personal spell.");
  expect(issues(use(ward.spell,"mmRange","mmRange"))[0]!.reasons).toContain("Duplicate metamagic");
  expect(issues({...use(ward.spell,"mmLong"),extend:true})[0]!.reasons).toContain("Duplicate Extend");
  expect(issues(use("scorchingRay","mmLong"))[0]!.reasons).toContain("Cannot extend spell");
  const priest: Caster = {id:"priest",class:"Cleric",alignment:["good"],preparations:[use(ward.spell,"mmOnly")]};
  expect(api.spells(user,priest).preparationIssues[0]!.reasons).toContain("Prepare this spell as a wizard.");
  const convert = api.spells(user,{...priest,preparations:[use(ward.spell,"mmHigh")]})
    .cast({instance:"cure",via:{kind:"prepared",id:"ward",convert:"cureLightWounds"}});
  expect(convert).toMatchObject({ available:true,metamagic:[],effectiveLevel:1 });
  const weak = {character:{...pc.character,scores:{aINT:11}},entries:pc.entries};
  expect(api.spells(weak,{...wizard,preparations:[{...use(ward.spell,"mmHigh"),slots:["2:1"]}]})
    .preparationIssues[0]!.reasons).toContain("Casting score too low");
  const bond = api.spells(user,{...wizard,bond:"object",books:[{...book,spells:[ward.spell]}]});
  expect(bond.cast({ instance:"bond",targets:["pc"],via:{kind:"bond",spell:ward.spell,metamagic:["mmHigh"]} }).available).toBe(false);
  expect(() => buildRulesPackage({ revision:"bad",metamagicEffects:{missing:"extend"} })).toThrow(/Missing metamagic/);
});

// docs/simulator-calibration.md, Obscuring Mist metadata. Only Minute gives a unit of time.
test("duration qualifiers cannot stand in for a missing duration", () => {
  const { tags } = coreSpells.obscuringMist!;
  expect(tags).toContain("sDuration.Dismiss");
  expect(tags).toContain("sRange.Feet");
  const pick = { ...ward,spell:"obscuringMist",slots:["2:1"],metamagic:["mmOnly"] };
  const student = { ...wizard,preparations:[pick] };
  expect(api.spells(pc,student).preparationIssues).toEqual([]);
  for (const tag of ["sDuration.PerLevel","sDuration.Dismiss"]) {
    const spells = { obscuringMist:{...coreSpells.obscuringMist!,tags:[tag]} };
    const trial = createSimulator(buildRulesPackage({revision:"qualifiers",spells},feats));
    const result = trial.spells({...pc,entries:[{id:"fOnly"}]},student);
    expect(result.preparationIssues[0]!.reasons).toEqual(["Missing spell metadata: sDuration"]);
    expect(api.metamagic(pc,"mmOnly","cHelpWiz",[tag]).reasons).toEqual(["Missing spell metadata: sDuration"]);
  }
  expect(api.metamagic(pc,"mmRange","cHelpWiz").reasons).toEqual(["Missing spell metadata: sRange"]);
});

// docs/simulator.md, package declarations can add an exact range without hiding a misspelling.
test("custom spell metadata survives a package round trip", () => {
  const spells = { ...coreSpells,trial:{...coreSpells.light!,tags:["sRange.Miles"]} };
  const rules = buildRulesPackage({revision:"tags",spells,spellTags:["sRange.Miles"]},feats);
  const trial = createSimulator(JSON.parse(JSON.stringify(rules)));
  expect(trial.metamagic(pc,"mmRange","cHelpWiz",spells.trial.tags).reasons).toEqual([]);
  expect(trial.metamagic(pc,"mmRange","cHelpWiz",["sRange.miles"]).reasons.join()).toContain("Unknown spell tag");
  for (const tag of ["sRange.personal","sRange.?","sDuration.instant","sRange.miles"])
    expect(() => buildRulesPackage({revision:"tags",spellTags:["sRange.Miles",tag]})).toThrow(/Invalid spell tag/);
  // Distance's extra requirement forbids exactly the declared range.
  const base = metamagicFeat({id:"fFar",name:"Distance",modifier:{id:"mmFar",label:"Distance",slotIncrease:1}});
  const limit = p.requireThat("No miles",p.absent(p.tagValue(p.self,"sRange","Miles")));
  const far = {...base,companion:{...base.companion!,programs:[...base.companion!.programs!,limit]}};
  const engine = createSimulator(buildRulesPackage({revision:"distance",spellTags:["sRange.Miles"]},
    catalog({name:"Distance",records:[far]})));
  const user = {...pc,entries:[{id:"fFar"}]};
  expect(engine.metamagic(user,"mmFar","cHelpWiz",["sRange.Miles"]).reasons).toEqual(["No miles"]);
  expect(engine.metamagic(user,"mmFar","cHelpWiz",["sRange.Close"]).reasons).toEqual([]);
});

// docs/metamagic.md, Range restriction above and Core Rulebook, Extend Spell and Heighten Spell.
test("compiled powers require the feat and apply to a particular prepared copy", () => {
  const volume = { ...book,spells:[ward.spell,"shield"] };
  const study = api.spells(pc,{ ...wizard,books:[volume] });
  const use = (id:string) => ({ ...ward,slots:["2:1"],metamagic:[id] });
  expect(study.prepare([{ ...use("mmRange"),spell:"shield" }],later).reasons).toContain("Cannot modify a personal spell.");
  expect(study.prepare([{ ...ward,metamagic:["mmRange"] }],later).proposed).toBeUndefined();
  expect(study.prepare([use("missing")],later).proposed).toBeUndefined();
  const cast = { instance:"spell",via:{kind:"prepared" as const,id:ward.id},targets:["pc"] };
  for (const [id,level,dc,duration] of [["mmRange",1,12,30],["mmLong",1,12,60],["mmHigh",2,13,30]] as const) {
    const proposal = study.prepare([use(id)],later).proposed!;
    const ready = api.spells(pc,proposal);
    expect(ready.occupancy.find(slot => slot.id === "2:1")?.state).toBe("prepared");
    expect(ready.cast(cast)).toMatchObject({ available:true,occupiedLevel:2,baseLevel:1,effectiveLevel:level,dc,duration });
    expect(api.spells({...pc,entries:[]},proposal).cast(cast).costs).toEqual([]);
  }
});
