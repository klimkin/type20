import { expect, test } from "bun:test";
import { createSimulator, type Caster, type Preparation } from "type20/simulator";
import { catalog, metamagicFeat } from "type20/pf1";
import { coreSpells } from "type20/simulator/core";
import { buildRulesPackage } from "type20/simulator/build";

const feats = catalog({ name:"Modifiers",records:[
  metamagicFeat({id:"fRange",name:"Range",modifier:{id:"mmRange",label:"Range",slotIncrease:1,excludePersonal:true}}),
  metamagicFeat({id:"fHigh",name:"Heighten one",modifier:{id:"mmHigh",label:"High",slotIncrease:1}}),
  metamagicFeat({id:"fLong",name:"Extend",modifier:{id:"mmLong",label:"Long",slotIncrease:1}}),
] });
const api = createSimulator(buildRulesPackage({ revision:"books",metamagicEffects:{mmHigh:"heighten",mmLong:"extend"},
  spells:{ ...coreSpells,shield:{school:"abjuration",levels:{Wizard:1},tags:["sRange.Personal"]},
    jump:{school:"transmutation",levels:{Wizard:1}},grease:{school:"conjuration",levels:{Wizard:1}},
    alarm:{school:"abjuration",levels:{Wizard:1}},blur:{school:"illusion",levels:{Wizard:2}} } },feats));
const pc = {character:{scores:{aINT:12},classes:{Wizard:3}},entries:[{id:"fRange"},{id:"fHigh"},{id:"fLong"}]};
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
  expect(reader.borrow(loan.id,"blur",true,true).available).toBe(false);
  expect(reader.borrow(loan.id,ward.spell,true,true)).toMatchObject({available:true,dc:16,decipherDC:21});
  expect(reader.prepare([ward],later).proposed).toBeUndefined();
  const borrowed = { ...ward,borrowed:{book:loan.id,deciphered:true,passed:true} };
  const ready = reader.prepare([borrowed],later).proposed!;
  expect(api.spells(pc,ready).replace(book.id,"ward")).toMatchObject({ gp:10,writeMinutes:60,
    proposed:{ preparations:[{spent:true}],books:[{...book,spells:[ward.spell]},loan,lost] } });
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
