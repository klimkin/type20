import { checkTag, type TagUse } from "./tags";
import { expression, hero, location, modifierTarget, selected, required, type Fields, type Frame, type Options, type PickState } from "./expressions";

function pick(frame: Frame, owner: string): PickState {
  if (!owner) return { fields: frame.self, tags: frame.tags };
  if (owner === "focus") return required(typeof frame.focus === "object" ? frame.focus : undefined, owner);
  if (owner === "eachpick") return required(frame.item, owner);
  const child = /^hero\.child\[(\w+)\]$/.exec(owner);
  if (child) return required([...frame.hero.weapons, ...frame.hero.maneuvers].find(p => p.fields.id === child[1]), owner);
  const menu = /^field\[(pChosen2?)\]\.chosen$/.exec(owner);
  if (menu) return required(selected(frame, owner, menu[1]!), owner);
  throw Error("Unsupported pick owner: " + owner);
}

type Statement = (frame: Frame) => void | "done" | "break" | "valid";

function tagFilter(source: string, use: TagUse) {
  const tokens = source.match(/!?\w+\.\w+|[()&|]|\S/g) ?? [];
  let index = 0;
  type Predicate = (pick: PickState) => boolean;
  function atom(): Predicate {
    const token = tokens[index++];
    if (token === "(") {
      const inside = any();
      if (tokens[index++] !== ")") throw Error("Unclosed simulation filter: " + source);
      return inside;
    }
    if (!token || !/^!?\w+\.\w+$/.test(token)) throw Error("Unsupported simulation filter: " + source);
    const tag = use(token.replace(/^!/, ""));
    return pick => pick.tags.includes(tag) !== token.startsWith("!");
  }
  function all(): Predicate {
    let result = atom();
    while (tokens[index] === "&") {
      index++;
      const left = result, right = atom();
      result = pick => left(pick) && right(pick);
    }
    return result;
  }
  function any(): Predicate {
    let result = all();
    while (tokens[index] === "|") {
      index++;
      const left = result, right = all();
      result = pick => left(pick) || right(pick);
    }
    return result;
  }
  const result = any();
  if (index !== tokens.length) throw Error("Unsupported simulation filter: " + source);
  return result;
}

function collection(line: string, use: TagUse): (f: Frame) => Iterable<PickState> {
  const bootstraps = /^foreach bootstrap in state\.thing\[(\w+)\](?: where "([^"]+)")?$/.exec(line);
  if (bootstraps) {
    const matches = bootstraps[2] ? tagFilter(bootstraps[2], use) : () => true;
    return f => required(f.bootstraps?.[bootstraps[1]!], line).filter(matches);
  }
  if (line === 'foreach pick in hero from BaseWep where "!component.BaseNatWep & (fieldval:wIs2nd <> 0 | fieldval:wIsDouble <> 0)"')
    return function* (f) {
      for (const weapon of f.hero.weapons) {
        if (!weapon.tags.includes("component.BaseNatWep") && (weapon.fields.wIs2nd || weapon.fields.wIsDouble))
          yield weapon;
      }
    };
  if (line === "foreach pick in hero from BaseWep") return f => f.hero.weapons;
  if (line === "foreach pick in hero from BaseRace") return f => f.hero.races;
  const spells = /^foreach pick in hero from BaseSpell where "Subtype\.(\w+)"$/.exec(line);
  if (spells) {
    const tag = use("Subtype." + spells[1]);
    return f => f.hero.spells.filter(spell => spell.tags.includes(tag));
  }
  if (line === 'foreach pick in hero from BaseSkill where "Helper.SkCatKnow"') {
    use("Helper.SkCatKnow");
    return f => f.hero.skills.filter(skill => skill.tags.includes("Helper.SkCatKnow"));
  }
  const equipment = /^foreach pick in hero from BaseEquip where "thingid\.(\w+)"$/.exec(line);
  if (equipment) {
    use("thingid." + equipment[1]);
    return f => f.hero.equipment.filter(item => item.fields.id === equipment[1]);
  }
  if (line === "foreach pick in hero from Spellcast") return f => f.hero.casters;
  if (line === "foreach pick in hero from BaseAttr")
    return () => ["aSTR","aDEX","aCON","aINT","aWIS","aCHA"].map(id => ({ fields: { id }, tags: [] }));
  const gear = /^foreach pick in hero from (BaseArmor|BaseWep|Ability|ManType) where "(!?\w+\.\w+(?: & !?\w+\.\w+)*)"$/.exec(line);
  if (gear) {
    const terms = gear[2]!.split(" & ").map(term => ({ id: use(term.replace(/^!/, "")), exclude: term.startsWith("!") }));
    return f => {
      const items = gear[1] === "ManType" ? f.hero.maneuvers : gear[1] === "Ability" ? f.hero.classAbilities : gear[1] === "BaseArmor" ? f.hero.armor : f.hero.weapons;
      return items.filter(item => terms.every(({ id, exclude }) => item.tags.includes(id) !== exclude));
    };
  }
  const compound = /^foreach pick in hero from BaseWep where "([^"]+)"$/.exec(line);
  if (compound) {
    const matches = tagFilter(compound[1]!, use);
    return f => f.hero.weapons.filter(matches);
  }
  if (line === 'foreach thing in BaseRace where "HasType.tpAnimal & !component.BaseComp & !Helper.Obsolete"') {
    const matches = tagFilter("HasType.tpAnimal & !component.BaseComp & !Helper.Obsolete", use);
    return f => required(f.catalog, line).filter(matches);
  }
  // The harness supplies the matching installed definitions.
  if (line === 'foreach thing in BaseSpell where "sLevel.3 & sSchool.Divination"' ||
      line === 'foreach thing in BaseRace where "(HasType.tpAnimal | HasType.tpMagBeast) & !component.BaseComp & !Helper.Obsolete"')
    return f => required(f.catalog,line);
  throw Error("Unsupported collection: " + line);
}

function macroArgument(text: string, use: TagUse) {
  if (/#\w+\[/.test(text)) throw Error("Nested macro in Hero Lab argument: " + text);
  return expression(text, use);
}

function statement(line: string, use: TagUse): Statement {
  const assignText = /^perform assignstr\[(left\(.+\))\]$/.exec(line);
  if (assignText) {
    const value = expression(assignText[1]!, use);
    return f => {
      const tag = String(value(f));
      checkTag(tag, f.knownTags);
      if (!f.tags.includes(tag)) f.tags.push(tag);
    };
  }
  const reduction = /^#applydr\[(\w+), (\w+)\]$/.exec(line);
  if (reduction) {
    const amount = expression(reduction[2]!, use);
    return f => { f.hero.reductions[reduction[1]!] = Math.max(f.hero.reductions[reduction[1]!] ?? 0, Number(amount(f))); };
  }
  const apply = /^#applyvalue\[(\w+), (\w+)\]$/.exec(line);
  if (apply) {
    const amount = expression(apply[2]!, use);
    return f => { required(f.hero.abilities[apply[1]!], line).abValue = Number(amount(f)); };
  }
  const resistance = /^#applysr\[(\w+)\]$/.exec(line);
  if (resistance) {
    const amount = expression(resistance[1]!, use);
    return f => { f.hero.sheet.spellResistance = Math.max(f.hero.sheet.spellResistance ?? 0, Number(amount(f))); };
  }
  if (line === "done") return () => "done";
  if (line === "break") return () => "break";
  if (line.startsWith("validif ")) {
    const check = expression(line.slice(8), use);
    return f => {
      if (f.timing !== "Validation") throw Error("validif outside validation");
      if (check(f)) return "valid";
    };
  }
  if (line.startsWith("doneif ")) {
    const check = expression(line.slice(7), use);
    return f => { if (check(f)) return "done"; };
  }
  if (line.startsWith("debug ")) {
    const message = expression(line.slice(6), use);
    return f => { f.trace?.push(String(message(f))); };
  }
  if (line === "perform field[pChosen].chosen.pulltags[Custom.?]")
    return f => { f.tags.push(...required(f.chosen,line).tags.filter(t => t.startsWith("Custom."))); };
  if (line === "perform forward[Custom.?]")
    return f => { f.hero.tags.push(...f.tags.filter(t => t.startsWith("Custom."))); };
  if (line === 'perform assignstr["SpInfo." & sref]')
    return f => { f.self.info = "SpInfo." + required(f.locals.sref,line); };
  if (/^perform delete\[Helper\.(?:AdjSpell|AdjConfer)\]$/.test(line))
    return f => { f.self.shown = 0; };
  if (line === "perform eachpick.setfocus") return f => { f.focus = required(f.item, line); };
  const pickFocus = /^perform hero\.child\[(\w+)\]\.setfocus$/.exec(line);
  if (pickFocus) return f => { f.focus = pick(f, "hero.child[" + pickFocus[1] + "]"); };
  const transfer = /^perform (?:(focus|eachpick|field\[pChosen2?\]\.chosen)\.)?(pulltags|pushtags)\[(\w+)\.\?\]$/.exec(line);
  if (transfer) {
    const group = transfer[3]! + ".";
    use(group + "?");
    return f => {
      const target = pick(f, transfer[1] ?? "").tags;
      const [from, to] = transfer[2] === "pulltags" ? [target, f.tags] : [f.tags, target];
      for (const tag of from.filter(tag => tag.startsWith(group))) if (!to.includes(tag)) to.push(tag);
    };
  }
  const fixedTag = /^perform (hero\.child\[\w+\]|focus)\.(assign|delete)\[(\w+\.(?:\w+|\?))\]$/.exec(line);
  if (fixedTag) {
    const name = use(fixedTag[3]!);
    if (fixedTag[2] === "assign" && name.endsWith(".?")) throw Error("Cannot assign a wildcard: " + name);
    return f => {
      const tags = pick(f, fixedTag[1]!).tags;
      if (fixedTag[2] === "assign") {
        if (!tags.includes(name)) tags.push(name);
      } else {
        for (let i = tags.length - 1; i >= 0; i--)
          if (name.endsWith("?") ? tags[i]!.startsWith(name.slice(0, -1)) : tags[i] === name) tags.splice(i, 1);
      }
    };
  }
  const focus = /^perform field\[(usrChosen[1234])\]\.chosen\.setfocus$/.exec(line);
  if (focus) return f => {
    selected(f, line, focus[1]!);
    f.focus = focus[1]!;
  };
  const localTag = /^perform (assign|delete)\[((?:CalcAttr|SpecialTab|gType)\.\w+)\]$/.exec(line);
  if (localTag) {
    const tag = use(localTag[2]!);
    return f => {
      const index = f.tags.indexOf(tag);
      if (localTag[1] === "assign" && index < 0) f.tags.push(tag);
      if (localTag[1] === "delete" && index >= 0) f.tags.splice(index, 1);
    };
  }
  const hide = /^perform delete\[(Helper\.ShowSpec|User\.Activation)\]$/.exec(line);
  if (hide) return f => {
    const index = f.tags.indexOf(hide[1]!);
    if (index !== -1) f.tags.splice(index, 1);
  };
  const assign = /^perform hero\.minion\[(\w+)\]\.assign\[(Custom\.\w+)\]$/.exec(line);
  if (assign) {
    const tag = use(assign[2]!);
    return f => { required(f.minions?.[assign[1]!], line).push(tag); };
  }
  const description = /^perform delete\[(DescInfo\.\w+)\]$/.exec(line);
  if (description) {
    const id = use(description[1]!);
    return f => { f.tags = f.tags.filter(tag => tag !== id); };
  }
  const tag = /^perform (hero|master|eachpick|(?:root\.)?field\[(pChosen2?|usrChosen[1234])\]\.chosen)\.(assign|delete)\[(\w+\.(?:\w+|\?))\]$/.exec(line);
  if (tag) {
    const [,target,slot,op] = tag;
    const id = use(tag[4]!);
    if (op === "assign" && id.endsWith(".?")) throw Error("Cannot assign a wildcard: " + id);
    return f => {
      const tags = target === "hero" ? f.hero.tags :
        required(target === "master" ? f.master : target === "eachpick" ? f.item : selected(f, target!, slot!), line).tags;
      if (op === "assign") {
        if (id.startsWith("Custom.") || id === "Hero.RageStance" || !tags.includes(id)) tags.push(id);
      } else {
        for (let i = tags.length - 1; i >= 0; i--)
          if (id.endsWith("?") ? tags[i]!.startsWith(id.slice(0,-1)) : tags[i] === id) tags.splice(i,1);
      }
    };
  }
  const note = /^#situational\[([^,]+), ?([^,]+), ?field\[(thingname|name)\]\.text\]$/.exec(line);
  if (note) {
    const owner = note[1]!;
    const target = modifierTarget(owner === "each" ? "eachpick" : owner.replace(/^hero\.childfound\[/, "hero.child["));
    const text = macroArgument(note[2]!, use);
    return f => {
      const entry = { target: target(f), text: String(text(f)), source: String(required(f.self[note[3]!],line)) };
      f.notes?.push(entry);
    };
  }
  const typed = /^#(enhancement|competence)bonus\[([^,]+),\s*([^,]+)\]$/.exec(line);
  if (typed) return statement("#applybonus[" + (typed[1] === "enhancement" ? "BonEnhance" : "BonComp") + "," +
    typed[2]!.replace(/^hero\.childfound\[/, "hero.child[") + "," + typed[3] + "]", use);
  const extra = /^#extradamage\[([^,]+), ?([^,]+), ?([^,]+)\]$/.exec(line);
  if (extra) {
    const target = modifierTarget(extra[1]!);
    const text = macroArgument(extra[2]!, use), type = macroArgument(extra[3]!, use);
    return f => { f.extraDamage?.push({ target: target(f), text: String(text(f)), type: String(type(f)) }); };
  }
  // A comma in the value would give Hero Lab an extra macro argument.
  const bonus = /^#apply(bonus|penalty)\[(\w+),\s*([^,]+),\s*([^,]+)\]$/.exec(line);
  if (bonus) {
    const [,operation,field,owner,amountText] = bonus;
    const id = modifierTarget(owner!);
    if (field === "ModCirc") throw Error("Circumstance modifiers must stack. Unexpected nonstacking macro: " + line);
    const penalty = operation === "penalty";
    const supported = penalty ? /^(Pen(Luck|Morale)|cmbPenalty)$/ :
      /^(Bon(Luck|Morale|Enhance|Insight|Alch|Comp|Profane|Sacred|Trait)|svResist|tACDeflect|cmbBonus)$/;
    if (!field || !supported.test(field)) throw Error("Unsupported modifier: " + line);
    const value = macroArgument(amountText!, use);
    return f => {
      const target = id(f);
      const amount = Number(value(f));
      f.bonuses?.push({field,target,amount});
      const byType = f.hero.bonuses[target] ??= {};
      const stack = penalty ? Math.min : Math.max;
      byType[field] = stack(byType[field] ?? 0,amount);
    };
  }
  const declaration = /^var (\w{1,10}) as (number|string)$/.exec(line);
  if (declaration) return f => { f.locals[declaration[1]!] ??= declaration[2] === "number" ? 0 : ""; };
  const set = /^(\S+) (=|\+=|-=|&=) (.+)$/.exec(line);
  if (set) {
    const [owner,key] = location(set[1]!), value = expression(set[3]!, use);
    return f => {
      const fields = owner(f), rhs = value(f);
      switch (set[2]) {
        case "=": fields[key] = set[1]!.endsWith(".text") ? String(rhs) : rhs; break;
        case "+=": fields[key] = Number(fields[key] ?? 0) + Number(rhs); break;
        case "-=": fields[key] = Number(fields[key] ?? 0) - Number(rhs); break;
        case "&=": fields[key] = String(fields[key] ?? "") + rhs; break;
      }
    };
  }
  throw Error("Unsupported statement: " + line);
}

// A procedure shares only locals declared by both it and the calling script.
// Keep each call's scratch space private and reject unknown or nested calls.
function procedure(source: string, use: TagUse): Statement {
  const body = parse(source, new Map(), use);
  const parameters = [...source.matchAll(/^\s*var (\w+) as (?:number|string)\s*$/gm)].map(m => m[1]!);
  return frame => {
    const shared = parameters.filter(name => Object.hasOwn(frame.locals, name));
    const locals = Object.fromEntries(shared.map(name => [name, frame.locals[name]!]));
    body({ ...frame, locals });
    for (const name of shared) frame.locals[name] = locals[name]!;
  };
}

function parse(source: string, procedures: ReadonlyMap<string, string>, use: TagUse): Statement {
  const lines = source.split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith("~") && s !== "trustme");
  let cursor = 0;
  function block(end?: string): Statement {
    const steps: Statement[] = [];
    while (cursor < lines.length) {
      const line = lines[cursor]!;
      if (/^(else|elseif|endif|next|nexteach|loop)\b/.test(line)) break;
      cursor++;
      if (line.startsWith("if ") || line.startsWith("if(")) {
        const branches: { test: ReturnType<typeof expression>; body: Statement }[] = [];
        let condition = line;
        while (true) {
          const match = /^(?:else)?if\s*(\(.+\)) then$/.exec(condition);
          if (!match) throw Error("Unsupported condition: " + condition);
          branches.push({ test: expression(match[1]!, use), body: block() });
          if (!lines[cursor]?.startsWith("elseif")) break;
          condition = lines[cursor++]!;
        }
        let fallback: Statement | undefined;
        if (lines[cursor] === "else") { cursor++; fallback = block(); }
        if (lines[cursor++] !== "endif") throw Error("Missing endif for " + line);
        steps.push(f => {
          for (const {test,body} of branches) if (test(f)) return body(f);
          return fallback?.(f);
        });
      } else if (line.startsWith("while ")) {
        const test = expression(line.slice(6), use), body = block("loop");
        steps.push(f => {
          for (let i = 0; test(f); i++) {
            if (i >= 10000) throw Error("Runaway loop: " + line);
            const result = body(f);
            if (result === "break") break;
            if (result) return result;
          }
        });
      } else if (line.startsWith("foreach ")) {
        const items = collection(line, use), body = block("nexteach");
        steps.push(f => {
          for (const item of items(f)) {
            f.onVisit?.();
            const iteration = { ...f, item };
            const result = body(iteration);
            if (iteration.focus === undefined) delete f.focus;
            else f.focus = iteration.focus;
            if (result === "break") break;
            if (result) return result;
          }
        });
      } else if (line.startsWith("for ")) {
        const match = /^for (\w+) = (\d+) to (\d+)$/.exec(line);
        if (!match) throw Error("Unsupported loop: " + line);
        const [,key,start,end] = match, body = block("next");
        steps.push(f => {
          for (let i = Number(start); i <= Number(end); i++) {
            f.locals[key!] = i;
            const result = body(f);
            if (result === "break") break;
            if (result) return result;
          }
        });
      } else if (line === "call foctoclass") {
        steps.push(f => {
          if (f.classLevel === undefined) delete f.focus;
          else f.focus = "$class";
        });
      } else if (line.startsWith("call ")) {
        steps.push(procedure(required(procedures.get(line.slice(5)), line), use));
      } else steps.push(statement(line, use));
    }
    if (end && lines[cursor++] !== end) throw Error("Expected " + end);
    return f => {
      for (const step of steps) {
        const result = step(f);
        if (result) return result;
      }
    };
  }
  const run = block();
  if (cursor !== lines.length) throw Error("Unexpected " + lines[cursor]);
  return run;
}

// Register references while parsing so skipped branches and empty loops
// cannot hide a typo. Validate against each fixture before changing state.
function compileScript(source: string, procedures: ReadonlyMap<string, string>): Statement {
  const names = new Set<string>();
  const run = parse(source, procedures, name => { names.add(name); return name; });
  return frame => {
    for (const name of names) checkTag(name, frame.knownTags);
    return run(frame);
  };
}

export function script(source: string, timing = "", procedures: ReadonlyMap<string, string> = new Map()) {
  const run = compileScript(source, procedures);
  return (self: Fields, options: Options = {}) => {
    const result = run({ ...options, timing, self, locals: {}, tags: options.tags ?? [], hero: options.hero ?? hero() });
    if (result === "break") throw Error("break outside a loop");
  };
}

// Hero Lab accepts an evaluation rule at the first successful validif.
export function valid(source: string,self: Fields,options: Options = {}) {
  const frame = { ...options,self,locals:{},timing:"Validation",tags:options.tags ?? [],hero:options.hero ?? hero() };
  return compileScript(source, new Map())(frame) === "valid";
}
