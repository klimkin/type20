import { library } from "./books";
import { equipped, type Equipment } from "./equipment";
import { castingChecks, recipients, resolveResponse, validateResponse, type CastCheck, type CastingInput, type ChannelArea,
  type Components, type HeldCharge } from "./casting-actions";
import { modifier } from "./advancement";
import { guidance, occupied as occupiedByCast, type Cost, type Effect, type Pending, type Timeline, type Turn } from "./time";

export type Tradition = "Wizard" | "Cleric";
type Alignment = "good" | "evil" | "lawful" | "chaotic";
export type Spell = {
  components?: Components;
  divineComponents?: Components;
  counters?: readonly string[];
  dispel?: boolean;
  school: string;
  tags?: readonly string[];
  levels: Partial<Record<Tradition, number>>;
  domains?: Readonly<Record<string, number>>;
  alignment?: Alignment;
  memory?: boolean;
  conversion?: "positive" | "negative";
  ticksPerLevel?: number;
  castingTicks?: number;
  communalUnit?: number;
  targetsPerLevel?: number;
  concentration?: boolean;
  rule?: string;
  restriction?: Effect["restriction"];
  rays?: { first: number; every: number; maximum: number; dice: number; sides: number; energy: string };
};
export type SpellList = Readonly<Record<string, Spell>>;
export type Book = { id: string; pages: number; borrowed?: boolean; spells: readonly string[]; accessible: boolean };
export type Preparation = { id: string; spell: string; slots: readonly string[]; extend?: boolean; metamagic?: readonly string[]; borrowed?: { book:string; deciphered:boolean; passed:boolean }; spent?: boolean };
export type Powers = {
  familiars: Readonly<Record<string, { field: string; bonus: number }>>;
  domains: Readonly<Record<string, { id: string; requiredLevel: number; daily: number; range: number;
    dice: number; sides: number; energy: string; attack: string }>>;
};
export type Caster = {
  id: string;
  class: Tradition;
  actor?: string;
  startingIntelligence?: number;
  learned?: Readonly<Record<number,readonly string[]>>;
  learningOverrides?: Readonly<Record<number,number>>;
  capacityScores?: { aINT?: number; aWIS?: number; aCHA?: number };
  casterLevel?: number;
  preparations: readonly Preparation[];
  books?: readonly Book[];
  school?: string;
  opposition?: readonly string[];
  bond?: "object" | "familiar";
  familiar?: { kind: string; inReach: boolean; withinMile: boolean; base?:import("./class-actions").FamiliarBase };
  domainSpent?: Readonly<Record<string, number>>;
  bondSpent?: boolean;
  extend?: boolean;
  domains?: readonly string[];
  alignment?: readonly Alignment[];
  deity?: readonly Alignment[];
  polarity?: "positive" | "negative";
  channelSpent?: number;
  selectiveChannel?: boolean;
};
export type Study = {
  mode: "daily" | "later";
  minutes: number;
  quiet: boolean;
  recent?: readonly string[];
  abandon?: readonly string[];
  rest?: { minutes: number; interruptions: number; uninterrupted: number };
  prayerTime?: boolean;
};
export type SpellItem = {
  id: string;
  kind: "scroll" | "wand";
  spell: string;
  casterLevel: number;
  charges: number;
  tradition: Tradition;
  deciphered?: boolean;
  locked?: boolean;
};
export type Cast = CastingInput & {
  instance: string;
  via: { kind: "prepared"; id: string; convert?: string } | { kind: "bond"; spell: string; extend?: boolean; metamagic?: readonly string[] }
    | { kind: "item"; item: SpellItem; checkPassed?: boolean } | { kind: "roll"; spell: string; casterLevel: number };
  targets?: readonly string[];
  split?: Readonly<Record<string, number>>;
  hits?: readonly boolean[];
};
type Slot = { id: string; level: number; type: "normal" | "domain" | "school" };
type CastingFacts = {
  context: import("./index").PlayContext;
  baseIntelligence?:number | undefined;
  equipment?:Equipment | undefined;
  currentWizard?:boolean;
  incompleteProgression?:boolean;
  familiarStats?:ReturnType<typeof import("./class-actions").familiarStats>;
  failure?:number;
  hands?:number;
  limits: string[];
  intelligence?: (number | undefined)[];
  metamagic?: (id:string,tags:readonly string[]) => { reasons:string[]; slotIncrease?:number; effect?:string };
  restricted: boolean;
  level: number;
  score: number | undefined;
  capacity: number | undefined;
  initial: number | undefined;
  charisma: number | undefined;
  channelScore: number | undefined;
  concentrationBonus: number | undefined;
  resistanceCheck?: number;
  timeline?: Timeline & { target: string; used?: Turn };
  activation?: DeviceChecks;
};

export type DeviceChecks = {
  modifier: number | undefined;
  reasons: string[];
  rolls?: { decipher?: number; activate?: number; ability?: number };
};

// Core Rulebook Wizard and Cleric Spells per Day, excluding the separate
// domain/school slot. Each character is a capacity, starting at level 0.
const progression = ["31","42","421","432","4321","4332","44321","44332","444321","444332",
  "4444321","4444332","44444321","44444332","444444321","444444332","4444444321","4444444332",
  "4444444433","4444444444"];
const opposed = { good: "evil", evil: "good", lawful: "chaotic", chaotic: "lawful" } as const;

// Only caller-owned facts belong in a save. The effective caster also
// contains the current build's derived level, school, bond and actor.
export function casting(list: SpellList, caster: Caster, facts: CastingFacts, powers?: Powers, saved = caster) {
  const { score, level } = facts;
  if (!Number.isInteger(level) || level < (facts.activation ? 0 : 1) || level > progression.length) throw Error("Invalid casting class level");
  const cl = caster.casterLevel ?? level;
  const timeline = facts.timeline;
  const actor = caster.actor ?? timeline?.target ?? "";
  const busy = !!timeline && occupiedByCast(timeline,actor).length > 0;
  // A different actor can act, but cannot reuse this caster's reserved slot.
  const committed = timeline?.pending?.costs ?? [];
  const reserved = new Set(committed.filter(c => c.source === caster.id && c.kind === "slot").map(c => c.id));
  const reservedItem = (item:SpellItem) =>
    committed.filter(c => c.kind === item.kind && c.id === item.id).length >= item.charges;
  const turn = guidance(timeline ?? { effects:[] },actor,
    !caster.actor || caster.actor === timeline?.target ? timeline?.used : undefined,facts.restricted);
  const blocked = (action: "standard" | "fullRound" | "swift") =>
    [...facts.limits,...turn?.find(row => row.action === action)?.reasons ?? []];
  const ability = score === undefined ? undefined : modifier(score);
  const capacity = facts.capacity === undefined ? undefined : modifier(facts.capacity);
  const concentration = ability === undefined || facts.concentrationBonus === undefined
    ? undefined : cl + ability + facts.concentrationBonus;
  const wizard = caster.class === "Wizard";
  const school = caster.school === "foresight" ? "divination" : caster.school;
  const opposition = (spell: Spell) => wizard && !!caster.opposition?.includes(spell.school);
  const books = caster.books ?? [];
  const lookup = (id: string) => Object.hasOwn(list,id) ? list[id] : undefined;
  const known = (id: string, accessible: boolean) =>
    books.some(book => !book.borrowed && (!accessible || book.accessible) && book.spells.includes(id));
  const alignment = [...caster.alignment ?? [], ...caster.deity ?? []];
  const polarity = alignment.includes("good") ? "positive" : alignment.includes("evil") ? "negative" : caster.polarity;
  const slots: Slot[] = [];
  const daily = Array.from(capacity === undefined ? "" : progression[level - 1]!, (digit, n) => {
    const extra = n && capacity !== undefined && capacity >= n ? 1 + Math.floor((capacity - n) / 4) : 0;
    const count = Number(digit) + extra;
    for (let k = 1; k <= count; k++) slots.push({ id: n + ":" + k, level: n, type: "normal" });
    if (n && !wizard) slots.push({ id: n + ":domain", level: n, type: "domain" });
    if (n && wizard && caster.school && caster.school !== "universalist")
      slots.push({ id: n + ":school", level: n, type: "school" });
    return count;
  });
  function domainLevel(spell: Spell) {
    return caster.domains?.flatMap(id => spell.domains?.[id] ?? []) ?? [];
  }
  function domainBase(spell: Spell, level: number, increase: number) {
    return domainLevel(spell).filter(n => n + increase <= level).sort((a,b) => a - b)[0];
  }
  function schoolRequirements() {
    if (wizard && caster.school && caster.school !== "universalist" &&
      (new Set(caster.opposition).size !== 2 || caster.opposition?.length !== 2 ||
        caster.opposition.includes(school!) || caster.opposition.includes(caster.school)))
      return ["Choose two distinct opposition schools"];
    return [];
  }
  function modifiers(pick:Preparation, spell:Spell) {
    const ids = pick.metamagic ?? [];
    const reasons:string[] = [];
    if (new Set(ids).size !== ids.length) reasons.push("Duplicate metamagic");
    let extend = !!pick.extend;
    const transforms = new Set<string>();
    let increase = Number(extend), heighten = 0;
    if (extend && !caster.extend) reasons.push("Cannot extend spell");
    for (const id of ids) {
      const result = facts.metamagic?.(id,spell.tags ?? []);
      if (!result || result.slotIncrease === undefined) {
        reasons.push("Missing metamagic definition: " + id);
        continue;
      }
      reasons.push(...result.reasons);
      if (result.effect && result.effect !== "heighten") {
        if (transforms.has(result.effect)) reasons.push("Duplicate metamagic effect");
        transforms.add(result.effect);
      }
      increase += result.slotIncrease;
      if (result.effect === "heighten") heighten += result.slotIncrease;
      if (result.effect === "extend") {
        if (extend) reasons.push("Duplicate Extend");
        extend = true;
      }
    }
    if (extend && (!spell.ticksPerLevel || spell.concentration)) reasons.push("Cannot extend spell");
    if (transforms.has("quicken") && (spell.castingTicks ?? 0) > 1) reasons.push("Casting time exceeds one round");
    return { reasons,extend,increase,heighten,transforms };
  }
  function validate(pick: Preparation, studying: boolean) {
    const spell = lookup(pick.spell);
    const reasons = schoolRequirements();
    if (score === undefined || capacity === undefined) reasons.push("Unresolved casting score");
    const occupied = pick.slots.map(id => slots.find(slot => slot.id === id));
    const first = occupied[0];
    if (spell && capacity === undefined) return reasons;
    if (!spell || !first) return [...reasons,"Unknown spell or slot"];
    if (occupied.length !== (opposition(spell) ? 2 : 1) || new Set(pick.slots).size !== pick.slots.length ||
      occupied.some(slot => slot?.level !== first.level)) reasons.push("Incorrect slot count or level");
    if (occupied.some(slot => slot?.type === "school" && spell.school !== school))
      reasons.push("Reserved for specialty school");
    const meta = modifiers(pick,spell);
    reasons.push(...meta.reasons);
    const base = first.type === "domain" ? domainBase(spell, first.level, meta.increase)
      : spell.levels[caster.class];
    if (base === undefined || base + meta.increase > first.level) reasons.push("Spell ineligible for slot");
    if (base !== undefined && score !== undefined && score < 10 + base + meta.heighten) reasons.push("Casting score too low");
    if (wizard && studying && !spell.memory) {
      const loan = pick.borrowed;
      if (loan) reasons.push(...volumes.borrow(loan.book,pick.spell,loan.deciphered,loan.passed).reasons);
      else if (!known(pick.spell,true)) reasons.push("Accessible spellbook required");
    }
    if (!wizard && spell.alignment && alignment.includes(opposed[spell.alignment])) reasons.push("Opposed alignment");
    return reasons;
  }
  function prepare(picks: readonly Preparation[], study: Study) {
    const reasons: string[] = [...facts.limits];
    if (capacity === undefined) reasons.push("Unresolved spell capacity");
    if (busy) reasons.push("Resolve pending cast before preparation");
    const count = picks.reduce((n,pick) => n + pick.slots.length,0);
    const minutes = Math.max(15, Math.ceil(60 * count / Math.max(1,slots.length)));
    if (reasons.length) return { minutes,reasons };
    const fresh = study.mode === "daily";
    if (!Number.isFinite(study.minutes) || study.minutes < 0) reasons.push("Invalid study duration");
    if (!picks.length && study.mode === "later") reasons.push("No spells selected");
    if (!study.quiet) reasons.push("Quiet environment required");
    if (fresh && wizard) {
      const rest = study.rest;
      if (!rest || !Number.isSafeInteger(rest.interruptions) || !Number.isFinite(rest.minutes) ||
        !Number.isFinite(rest.uninterrupted) || rest.interruptions < 0 || rest.uninterrupted > rest.minutes || rest.minutes < 480 + 60 * rest.interruptions || rest.uninterrupted < 60)
        reasons.push("Insufficient wizard rest");
    }
    if (fresh && !wizard && !study.prayerTime) reasons.push("Outside prayer time");
    if (fresh && !study.recent) reasons.push("Supply preparations cast in the preceding eight hours");
    if (fresh && study.recent?.some(id => !caster.preparations.some(pick => pick.id === id && pick.spent)))
      reasons.push("Unknown recent cast");
    if (study.abandon?.some(id => !fresh || !caster.preparations.some(p => p.id === id && !p.spent)))
      reasons.push("Cannot abandon that preparation");
    const replacement = new Set(picks.flatMap(p => p.slots));
    const retained = caster.preparations.filter(pick => {
      if (!fresh) return true;
      if (pick.spent) return study.recent?.includes(pick.id);
      return !study.abandon?.includes(pick.id) && !pick.slots.some(id => replacement.has(id));
    });
    const occupied = new Set(retained.flatMap(pick => pick.slots));
    const ids = new Set(retained.map(pick => pick.id));
    for (const id of reserved) if (!retained.some(p => p.id === id && !p.spent))
      reasons.push("Preparation reserved for pending cast");
    if (study.minutes < minutes) reasons.push("Insufficient preparation time");
    for (const pick of picks) {
      reasons.push(...validate(pick,true));
      if (pick.spent || ids.has(pick.id) || pick.slots.some(id => occupied.has(id))) reasons.push("Preparation or slot unavailable");
      ids.add(pick.id);
      for (const id of pick.slots) occupied.add(id);
    }
    return { minutes, reasons, ...(!reasons.length && { proposed: { ...saved, preparations: [...retained,...picks] } }) };
  }
  const maximum = facts.channelScore === undefined || wizard ? undefined : 3 + modifier(facts.channelScore);
  function channel(kind: "damage" | "heal", area?:ChannelArea) {
    const reasons = [...blocked("standard")];
    if (!polarity || maximum === undefined || facts.charisma === undefined || wizard) reasons.push("Cleric, polarity and Charisma required");
    const spent = caster.channelSpent ?? 0;
    if (!Number.isSafeInteger(spent) || spent < 0) reasons.push("Invalid channel spending");
    const remaining = maximum === undefined ? undefined : maximum - spent;
    if (remaining !== undefined && remaining <= 0) reasons.push("No channel uses remaining");
    const living = (polarity === "positive") === (kind === "heal");
    const dice = facts.incompleteProgression ? undefined : Math.ceil(level / 2);
    const targets = area && dice !== undefined && recipients(area,living ? "living" : "undead",kind === "heal",dice,
      !!caster.selectiveChannel,facts.charisma,reasons);
    const costs: Cost[] = reasons.length ? [] : [{ source: caster.id, kind: "channel", id: "channel" }];
    return { reasons, costs, maximum, remaining, polarity, target: living ? "living" : "undead", ...(targets && {targets}),
      dice, sides: 6, ...(kind === "damage" && facts.charisma !== undefined &&
        { save: "Will", dc: 10 + Math.floor(level / 2) + modifier(facts.charisma) }) };
  }
  function cast(input: Cast) {
    const { via, instance, hits } = input;
    const reasons: string[] = [];
    const decisions: string[] = [];
    const costs: Cost[] = [];
    const effects: Effect[] = [];
    const checks:CastCheck[] = [];
    let transforms = new Set<string>();
    let casterLevel = cl;
    let id = "", extend = false, domain = false;
    let increase = 0, heighten = 0;
    let applied: readonly string[] = [];
    let occupied: readonly string[] = [];
    let checkDC: number | undefined;
    if (via.kind === "prepared") {
      const pick = caster.preparations.find(p => p.id === via.id);
      if (!pick || pick.spent) reasons.push("Preparation missing or expended");
      else {
        reasons.push(...unavailable(pick.id));
        id = pick.spell;
        occupied = pick.slots;
        const definition = lookup(id);
        if (definition && via.convert === undefined) {
          ({ extend,increase,heighten,transforms } = modifiers(pick,definition));
          applied = pick.metamagic ?? [];
        }
        const slot = slots.find(s => s.id === pick.slots[0]);
        domain = slot?.type === "domain";
        if (via.convert !== undefined) {
          const replacement = lookup(via.convert);
          if (wizard || !polarity || !slot?.level || !definition?.levels.Cleric || domain || replacement?.conversion !== polarity ||
            (replacement.levels.Cleric ?? Infinity) > slot.level) reasons.push("Cannot convert this preparation");
          id = via.convert;
          extend = false;
        }
        if (slot?.level) costs.push({ source: caster.id, kind: "slot", id: pick.id });
      }
    } else if (via.kind === "bond") {
      id = via.spell;
      reasons.push(...schoolRequirements());
      if (committed.some(c => c.source === caster.id && c.kind === "bond"))
        reasons.push("Bond reserved for pending cast");
      if (!wizard || caster.bond !== "object" || caster.bondSpent || !known(id,false) || via.extend || via.metamagic?.length)
        reasons.push("Bond unavailable or spell ineligible");
      costs.push({ source: caster.id, kind: "bond", id: "bond" });
    } else if (via.kind === "item") {
      const item = via.item;
      id = item.spell;
      casterLevel = item.casterLevel;
      if (!Number.isSafeInteger(item.charges) || item.charges < 1) reasons.push("Empty item");
      else if (reservedItem(item)) reasons.push("Item reserved for pending cast");
      if (facts.activation) {
        if (item.locked) reasons.push("Use Magic Device retry unavailable for this item");
      } else if (item.kind === "scroll") {
        if (!item.deciphered || item.tradition !== caster.class) reasons.push("Wrong scroll tradition or undeciphered scroll");
        if (cl < casterLevel) {
          checkDC = casterLevel + 1;
          if (via.checkPassed === undefined) decisions.push("Supply caster level check against DC " + checkDC);
          else if (!via.checkPassed) reasons.push("Scroll check failed. Resolve mishap separately.");
        }
      }
      costs.push({ kind: item.kind, id: item.id, source: caster.id });
    } else {
      id = via.spell;
      casterLevel = via.casterLevel;
    }
    const spell = lookup(id);
    const reading = via.kind === "item" && facts.activation && via.item.kind === "scroll" && !via.item.deciphered;
    const quick = transforms.has("quicken");
    const action = input.counter ? "readied" : quick ? "swift" : spell?.castingTicks || reading ? "fullRound" : "standard";
    if (action === "readied") reasons.push(...facts.limits,...occupiedByCast(timeline ?? {effects:[]},actor));
    else if (via.kind !== "roll") reasons.push(...blocked(action));
    if (!instance) reasons.push("Missing cast instance");
    const occupiedLevel = slots.find(slot => slot.id === occupied[0])?.level;
    if ((via.kind === "bond" || via.kind === "prepared") && concentration === undefined)
      reasons.push("Unresolved casting score or concentration");
    const baseLevel = domain && spell ? domainBase(spell, occupiedLevel ?? 0, increase)
      : spell?.levels[via.kind === "item" ? via.item.tradition : caster.class];
    if (via.kind === "item" && spell?.levels[caster.class] === undefined) reasons.push("Spell not on class list");
    if (!Number.isSafeInteger(casterLevel) || casterLevel < 1) reasons.push("Invalid caster level");
    if (!spell || baseLevel === undefined) reasons.push("Spell unavailable to this class");
    else {
      if (via.kind === "bond" && (opposition(spell) || baseLevel >= daily.length)) reasons.push("Bond cannot cast this spell");
      if (via.kind === "item" && casterLevel < 2 * baseLevel - 1) reasons.push("Invalid item caster level");
      if (via.kind === "item" && via.item.kind === "wand" && baseLevel > 4) reasons.push("Spell exceeds wand limit");
      if (!facts.activation && via.kind !== "roll" && !(via.kind === "item" && via.item.kind === "wand") && (score === undefined || score < 10 + baseLevel + heighten))
        reasons.push("Casting score too low");
      if (!wizard && spell.alignment && alignment.includes(opposed[spell.alignment])) reasons.push("Opposed alignment");
    }
    const duration = (spell?.ticksPerLevel ?? 0) * casterLevel * (extend ? 2 : 1);
    const targets = [...input.targets ?? []].sort();
    if (input.split && !spell?.communalUnit) reasons.push("Duration cannot be split");
    if (spell?.communalUnit && targets.length) reasons.push("Supply recipients in the duration split");
    const response = !!(input.counter || input.dispel);
    if (input.held?.actor && actor && input.held.actor !== actor) reasons.push("Charge held by another actor");
    if (via.kind === "roll" && (response || input.hold || input.defensive)) reasons.push("Roll previews cannot resolve actions");
    if (input.hold && (!spell?.tags?.includes("sRange.Touch") || spell.communalUnit || spell.castingTicks ||
        targets.length || input.split || via.kind === "item")) reasons.push("Single undelivered touch spell required");
    const owner = actor || caster.id;
    const common = { id, source:owner, casterLevel, ...(spell?.tags?.includes("sDuration.Dismiss") && {dismissible:true}),
      ...(spell?.rule && { rule: spell.rule }),
      ...(spell?.restriction && { restriction: spell.restriction }) };
    if (!reading && !response && !input.hold && via.kind !== "roll" && spell && (duration || spell.concentration)) {
      if (spell.communalUnit) {
        const split = Object.entries(input.split ?? {}).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0);
        if (!split.length) decisions.push("Divide duration between targets");
        if (split.some(([target,ticks]) => !target || !Number.isSafeInteger(ticks) || ticks <= 0 || ticks % spell.communalUnit!) ||
          split.reduce((sum,[,ticks]) => sum + ticks,0) > duration) reasons.push("Invalid duration allocation");
        for (const [target,remaining] of split)
          effects.push({ ...common, instance: instance + "/" + target, targets: [target], remaining });
      } else {
        if (!targets.length) decisions.push("Choose a target");
        if (targets.some(target => !target) || new Set(targets).size !== targets.length || targets.length > (spell.targetsPerLevel ? spell.targetsPerLevel * casterLevel : 1))
          reasons.push("Invalid targets");
        effects.push({ ...common, instance, targets, ...(duration && { remaining: duration }),
          ...(spell.concentration && { concentration: instance }) });
      }
    }
    const ray = spell?.rays;
    const count = ray && casterLevel >= ray.first && Number.isSafeInteger(casterLevel)
      ? Math.min(ray.maximum, 1 + Math.floor((casterLevel - ray.first) / ray.every)) : 0;
    if (ray && !count) reasons.push("Caster level too low for ray");
    if (hits && hits.length !== count) reasons.push("Expected one result per ray");
    const rays = Array.from({ length: count }, (_,index) => ({ index, attack: "rangedTouch",
      dice: hits?.[index] === false ? 0 : ray!.dice, sides: ray!.sides, energy: ray!.energy }));
    const arcane = via.kind === "item" ? via.item.tradition === "Wizard" : wizard;
    const raw = arcane ? spell?.components : spell?.divineComponents ?? spell?.components;
    const parts = raw && { ...raw, ...(transforms.has("still") && {somatic:false}),
      ...(transforms.has("silent") && {verbal:false}) };
    const device = via.kind === "item";
    const unknownLevel = facts.incompleteProgression && !device && via.kind !== "roll";
    const wand = device && via.item.kind === "wand";
    // Spell completion uses the final words and gestures. Spell trigger
    // uses one spoken word. Check both before proposing an activation roll.
    const unconfirmed:string[] = [];
    if (!reading && via.kind !== "roll") {
      if ((wand || parts?.verbal) && input.components?.speech === false) reasons.push("Verbal component required");
      if (wand && !input.components?.freeHand && (facts.hands ?? 0) >= 2 && !facts.equipment?.items.some(item =>
        equipped(item) && item.instance === via.item.id && (item.weapon || item.defense?.kind === "shield")))
        reasons.push("A hand must hold the wand");
      if (!wand && parts?.somatic && !(input.components?.freeHand ?? ((facts.hands ?? 0) < 2)))
        reasons.push("Free hand required");
      if (!wand && !parts) {
        unconfirmed.push("spell components");
        if (facts.context.requireComplete) reasons.push("Missing spell component definition");
      }
      if ((wand || parts?.verbal) && input.components?.speech === undefined) unconfirmed.push("speech");
      if (facts.hands === undefined && (wand ? !input.components?.freeHand :
        parts?.somatic && input.components?.freeHand === undefined))
        unconfirmed.push("free hand");
      if (!device) {
        if (parts?.material && input.components?.pouch === undefined) unconfirmed.push("component pouch");
        if (parts?.focus && input.components?.focus === undefined) unconfirmed.push("focus");
        if (parts?.divineFocus && input.components?.divineFocus === undefined) unconfirmed.push("divine focus");
      }
      if (facts.context.requireComplete && !reasons.length)
        for (const component of unconfirmed) decisions.push("Confirm " + component);
    }
    if (via.kind === "item" && facts.activation && !reasons.length) {
      const item = via.item;
      const { modifier, rolls } = facts.activation;
      reasons.push(...facts.activation.reasons);
      const n = lookup(id)?.levels[item.tradition];
      function check(purpose: "decipher" | "activate" | "ability", dc: number) {
        if (reasons.length || decisions.length) return;
        const die = rolls?.[purpose];
        const passed = die !== undefined && modifier !== undefined && die + modifier >= dc;
        checks.push({ purpose, dc, ...(modifier !== undefined && { modifier }), ...(die !== undefined && { passed }) });
        if (die === undefined) decisions.push("Roll Use Magic Device to " + purpose + " against DC " + dc);
        else if (!Number.isInteger(die) || die < 1 || die > 20) reasons.push("Invalid d20 result");
        else if (!passed) reasons.push("Use Magic Device failed: " + purpose);
      }
      if (item.kind === "scroll" && n !== undefined) {
        if (!item.deciphered) {
          check("decipher",25 + n);
          if (checks[0]?.passed) decisions.push("Complete one minute of concentration before activation");
        }
        if (score === undefined || score < 10 + n) check("ability",25 + n);
      }
      check("activate",item.kind === "wand" ? 20 : 20 + casterLevel);
    }
    const effective = (baseLevel ?? 0) + heighten;
    if (response && (targets.length || input.split || hits)) reasons.push("Choose a response or ordinary targets");
    if (spell?.dispel && !response && via.kind !== "roll") decisions.push("Choose a spell to dispel or counter");
    if (response && spell?.castingTicks && !quick) reasons.push("Immediate response required");
    if (input.counter && device) reasons.push("A magic item cannot counterspell");
    if (input.defensive && (wand || quick)) reasons.push("Defensive casting unnecessary");
    const failure = arcane && !wand ? facts.failure ?? 0 : 0;
    // Identification precedes the attempt. The dispel check follows a
    // successful casting, so armor failure never asks for a dispel roll.
    if (response && spell && !reasons.length && !decisions.length)
      validateResponse(input,spell,id,owner,reasons,decisions,checks);
    const failed = via.kind !== "roll" && !wand && !reading && !reasons.length && !decisions.length ?
      castingChecks(input,device ? undefined : parts,failure,concentration,effective,reasons,decisions,checks,
        parts && !!parts.somatic) : undefined;
    const resolved = response && spell && !failed && !reasons.length && !decisions.length
      ? resolveResponse(input,spell,casterLevel,owner,decisions,checks) : undefined;
    const attempted = !reasons.length && !decisions.length;
    const available = attempted && !failed;
    if (failed) reasons.push("Failed " + failed);
    if (attempted && !device && parts?.materialGP) costs.push({kind:"material",source:caster.id,id,amount:parts.materialGP});
    const held: HeldCharge | undefined = available && input.hold ? {instance,spell:id,source:caster.id,
      ...(actor && {actor}),...((duration || spell?.concentration) && {effect:{...common,instance,
        ...(duration && {remaining:duration}),...(spell?.concentration && {concentration:instance})}})} : undefined;
    const pending: Pending | undefined = available && !quick && spell?.castingTicks && via.kind !== "roll"
      ? { ...(caster.actor && { actor: caster.actor }), instance, remaining: spell.castingTicks, costs, effects } : undefined;
    const dcAbility = via.kind === "item" && baseLevel !== undefined ? Math.floor(baseLevel / 2) : ability;
    const decipher = checks[0]?.purpose === "decipher" ? { ticks:10, passed:checks[0].passed } : undefined;
    const lock = checks.some(check => check.purpose === "activate" && check.passed === false &&
      facts.activation?.rolls?.activate === 1);
    return { context:facts.context, unconfirmed, damagePreview:!!ray && !hits,
      available, reasons, decisions, checks, ...(decipher && { decipher }), ...(lock && { retryHours: 24 }), source: caster.id, spell: id, occupied,
      casterLevel:unknownLevel ? undefined : casterLevel,
      ...(via.kind === "item" ? { resistanceCheck: casterLevel } :
        facts.resistanceCheck !== undefined && { resistanceCheck: facts.resistanceCheck + casterLevel - cl }),
      ...(concentration !== undefined && { concentration }),
      ...(occupiedLevel !== undefined && { occupiedLevel }),
      ...(baseLevel !== undefined && { baseLevel, effectiveLevel: baseLevel + heighten, metamagic:applied,
        ...(dcAbility !== undefined && { dc: 10 + baseLevel + heighten + dcAbility }) }),
      ...(checkDC && { checkDC }), duration:unknownLevel ? undefined : duration,
      rays:available && !response ? rays : [], ...(pending && { pending }),
      ...(attempted && via.kind !== "roll" && !device && input.held && {releaseHeld:input.held.instance}),
      action, ...(failed && {failed}), ...(held && {held}), ...(!device && parts && {components:parts}),
      ...(available && input.counter && {countered:resolved}),
      ...(available && input.dispel && {dispelled:resolved ? [input.dispel.effect.instance] : []}),
      costs: attempted && !pending ? costs : [], effects: available && !pending ? effects : [] };
  }

  function domainPower(domain: string): Partial<Powers["domains"][string]> & {
    reasons: string[]; costs: Cost[]; bonus?: number; maximum?: number; remaining?: number;
  } {
    const power = powers?.domains[domain];
    if (wizard || !caster.domains?.includes(domain) || !power || level < power.requiredLevel)
      return { reasons: ["Domain power unavailable"], costs: [] };
    if (capacity === undefined || ability === undefined) return { reasons: ["Unresolved Wisdom"], costs: [] };
    const maximum = power.daily + capacity;
    const spent = caster.domainSpent?.[domain] ?? 0;
    if (!Number.isSafeInteger(spent) || spent < 0) return { reasons: ["Invalid domain spending"], costs: [] };
    const remaining = maximum - spent;
    const reasons = [...blocked("standard"), ...remaining > 0 ? [] : ["Domain uses exhausted"]];
    const costs: Cost[] = reasons.length ? [] : [{ source: caster.id, kind: "domain", id: domain }];
    return { ...power, bonus: Math.floor(level / 2), maximum, remaining, reasons, costs };
  }
  const companion = wizard && caster.bond === "familiar" ? caster.familiar : undefined;
  const familiar = companion && { alertness: companion.inReach,
    ...(companion.withinMile && { benefit: powers?.familiars[companion.kind] }) };
  const free = wizard && !facts.incompleteProgression ? {
    ...(facts.initial !== undefined && { firstLevel: 3 + Math.max(0,modifier(facts.initial)) }), later: (level - 1) * 2,
    cantrips: Object.keys(list).filter(id => list[id]!.levels.Wizard === 0 && !opposition(list[id]!)).sort(),
  } : undefined;
  const overrides = new Map<number,number>();
  const learning = !free ? [] : Array.from({ length:level },(_,i) => {
    const step = i+1;
    const history = facts.intelligence?.[i];
    const built = !!facts.intelligence?.length;
    const override = !built ? facts.capacity :
      facts.currentWizard && step === level ? caster.capacityScores?.aINT : undefined;
    if (i && override !== undefined && !caster.learned?.[step])
      overrides.set(step,override);
    const recorded = caster.learned?.[step] && caster.learningOverrides?.[step];
    return { level:step, count:i ? 2 : free.firstLevel, highest:progression[i]!.length - 1,
      intelligence:i ? recorded ?? overrides.get(step) ?? (built ? history : facts.baseIntelligence) : facts.initial };
  });
  function unavailable(id:string) {
    const reasons = [...preparationIssues.find(issue => issue.preparation === id)?.reasons ?? []];
    if (reserved.has(id)) reasons.push("Preparation reserved for pending cast");
    return reasons;
  }
  const volumes = library(saved,lookup,school,learning,overrides,free?.cantrips ?? [],
    facts.incompleteProgression ? ["Unresolved casting progression"] : schoolRequirements(),unavailable,reservedItem,
    [...facts.limits,...(busy ? ["Resolve pending cast before spellbook work"] : [])]);
  // A truncated history cannot establish that a saved claim was illegal.
  if (facts.incompleteProgression) volumes.learningIssues = Object.keys(saved.learned ?? {})
    .map(level => ({level,message:"Unresolved casting progression"}));
  const preparationIssues = caster.preparations.flatMap((pick,index) => {
    const reasons = validate(pick,false);
    if (caster.preparations.some((other,i) => i !== index &&
      (other.id === pick.id || other.slots.some(slot => pick.slots.includes(slot))))) reasons.push("Conflicting preparations");
    return reasons.length ? [{ preparation:pick.id,reasons }] : [];
  });
  const occupancy = slots.map(slot => {
    const pick = caster.preparations.find(p => p.slots.includes(slot.id));
    return { ...slot, state:!pick ? "open" : pick.spent ? "spent" : "prepared", preparation:pick?.id };
  });
  return { context:facts.context, source: caster.id, capacityStatus: capacity === undefined ? "unresolved" as const : "calculated" as const,
    daily, slots, occupancy, preparationIssues, ...(concentration !== undefined && { concentration }),
    casterLevel:facts.incompleteProgression ? undefined : cl,
    ...(facts.resistanceCheck !== undefined && { resistanceCheck: facts.resistanceCheck }), prepare, channel, ...volumes, cast,
    ...(free && { free }), domainPower, ...(familiar && { familiar }),
    ...(facts.familiarStats && {familiarStats:facts.familiarStats}) };
}
