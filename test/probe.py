"""Translate only our generated subset for smoke tests. Run on trusted build products only.
No Classic binary, UI, macro library or portfolio serialization is involved."""

import json
import re
import sys
from pathlib import Path
from xml.etree import ElementTree as ET

rolls = ["Attack", "svRef", "svFort", "AllSkills", "svWill", "Initiative"]
alignments = "LG NG CG LN N CN LE NE CE".split()


def expression(expr):
    expr = re.sub(r"tagis\[Custom\.(\w+)\]", r"int('\1' in tags)", expr)
    expr = re.sub(r"herofield\[(\w+)\]\.value", r"f['sheet']['\1']", expr)
    expr = re.sub(r"hero\.child\[(\w+)\]\.field\[tSpeed\]\.value", r"f['sheet']['\1']", expr)
    expr = re.sub(r"#value\[(\w+)\]", r"f['sheet']['\1']", expr)
    expr = re.sub(r"eachpick\.field\[(\w+)\]\.value", r"item['\1']", expr)
    expr = re.sub(r"field\[pChosen\]\.chosen\.field\[(\w+)\]\.(text|value|arrayvalue)", r"f['pChosen']['\1']", expr)
    expr = re.sub(r"hero\.childlives\[(\w+)\]", r"int('\1' in tags)", expr)
    expr = re.sub(r"template\[(\w+)\]\.field\[(\w+)\]\.value", r"f['\1']['\2']", expr)
    expr = re.sub(r"template\[(\w+)\]\.(visible|left|top|width|height)", r"f['\1']['\2']", expr)
    expr = re.sub(r"portal\[(\w+)\]\.(visible|left|top|width)", r"ui_\1_\2", expr)
    expr = re.sub(r"root\.gizmo\.child\[(\w+)\]\.field\[(\w+)\]\.(text|value)", r"parent['\1']['\2']", expr)
    expr = re.sub(r"gizmo\.child\[(\w+)\]\.field\[(\w+)\]\.(text|value)", r"f['\1']['\2']", expr)
    expr = re.sub(r"hero\.child\[(\w+)\]\.field\[(Bonus|tDamBonus)\]\.value", r"f['sheet']['\1']", expr)
    expr = re.sub(r"#skillbonus\[(\w+)\]", r"f['sheet']['\1']", expr)
    expr = expr.replace("field[pChosen].ischosen", "length(f['pChosen'])")
    expr = expr.replace("field[pChosen].chosen.idstring", "f['pChosen']")
    expr = expr.replace("field[pModeTable].arraytext", "f['pModeTable']")
    expr = expr.replace("field[usrChosen1].ischosen", "length(f['usrChosen1'])")
    expr = expr.replace("field[usrChosen1].chosen.idstring", "f['usrChosen1']")
    parts = expr.split(" & ")
    if len(parts) > 1:
        return "+".join("str(" + expression(x) + ")" for x in parts)
    expr = re.sub(r"hero\.child\[(\w+)\]\.field\[Penalty\]\.value", r"pen['\1']", expr)
    expr = re.sub(r"hero\.tagis\[Alignment\.(\w+)\]", r"int('\1' in tags)", expr)
    expr = re.sub(r"root\.field\[(\w+)\]\.(text|value)", r"parent['\1']", expr)
    expr = expr.replace("eachthing.field[name].text", "current[0]")
    expr = re.sub(r"field\[(\w+)\]\.(text|value)", r"f['\1']", expr)
    return (
        expr.replace("eachthing.field[name].text", "current[0]")
        .replace("eachthing.idstring", "current[1]")
        .replace("state.isload", "loading")
        .replace("state.timing", "timing")
        .replace("<>", "!=")
    )


def condition(expr):
    return expression(expr).replace(" = ", " == ")


def translate(code, timing):
    lines = ["def evaluate(f,tags,pen,luck,random,loading,parent,isroot,catalog,debug):"]
    depth = 1
    for raw in code.splitlines():
        t = raw.strip()
        if not t or t.startswith("~") or t == "trustme":
            continue
        if t in ("next", "endif", "nexteach", "loop"):
            depth -= 1
            continue
        if t.startswith("var "):
            _, var, _, kind = t.split()
            assert len(var) <= 10
            st = var + ("=0" if kind == "number" else "=''")
        elif t.startswith("debug "):
            st = "debug.append(" + expression(t[6:]) + ")"
        elif t.startswith("doneif "):
            st = "if " + condition(t[7:]) + ": return"
        elif t == "done":
            st = "return"
        elif t == "perform field[pChosen].chosen.pulltags[Custom.?]":
            st = "tags.update(f['pChosen']['tags'])"
        elif t.startswith("foreach pick in hero from BaseArmor where "):
            terms = re.findall(r"!?\w+\.\w+", t)
            st = f"for item in eligible(f['armor'], {terms!r}):"
        elif t.startswith("perform eachpick."):
            op, tag = re.fullmatch(r"perform eachpick\.(assign|delete)\[(\w+\.\w+)\]", t).groups()
            method = "add" if op == "assign" else "discard"
            st = f"item['tags'].{method}('{tag}')"
        elif t.startswith("foreach "):
            assert t == 'foreach thing in BaseSpell where "sLevel.3 & sSchool.Divination"'
            st = "for current in catalog:"
        elif t.startswith("perform assignstr"):
            assert t == 'perform assignstr["SpInfo." & sref]'
            st = "f['info']='SpInfo.'+sref"
        elif t.startswith("while "):
            st = "while " + condition(t[6:]) + ":"
        elif " &= " in t:
            left, right = t.split(" &= ", 1)
            st = expression(left) + " += " + expression(right)
        elif t.startswith("for "):
            m = re.fullmatch(r"for (\w+) = (\d+) to (\d+)", t)
            st = "for %s in range(%s,1+%s):" % m.groups()
        elif t.startswith("if "):
            assert t.endswith(" then")
            st = "if " + condition(t[3:-5]) + ":"
        elif t.startswith("elseif "):
            depth -= 1
            st = "elif " + condition(t[7:-5]) + ":"
        elif t == "else":
            depth -= 1
            st = "else:"
        elif t == "perform forward[Custom.?]":
            st = "f['hero_tags'].update(tags)"
        elif t.startswith("perform hero.assign[Custom."):
            st = "f.get('hero_tags', tags).add(" + repr(t.split(".")[-1].strip("]")) + ")"
        elif t in ("perform delete[Helper.AdjSpell]", "perform delete[Helper.AdjConfer]",
                    "perform delete[User.Activation]", "perform delete[Helper.ShowSpec]"):
            st = "f['shown']=False"
        elif t.startswith("#applybonus"):
            k = re.fullmatch(r"#applybonus\[(?:BonLuck|BonMorale),hero.child\[(\w+)\],bonus\]", t)[
                1
            ]
            st = f"luck['{k}']=max(luck['{k}'],bonus)"
        else:
            assert " = " in t or " += " in t or " -= " in t, t
            st = (
                expression(t)
                if " & " not in t
                else expression(t.split(" = ")[0]) + " = " + expression(t.split(" = ")[1])
            )
        lines.append("    " * depth + st)
        if st.endswith(":"):
            depth += 1
    assert depth == 1
    def eligible(items, terms):
        for item in items:
            if all((term.lstrip("!") in item["tags"]) != term.startswith("!") for term in terms):
                yield item

    ns = dict(
        __builtins__={},
        timing=timing,
        eligible=eligible,
        str=str,
        signed=lambda n: f"{n:+d}",
        int=int,
        range=range,
        max=max,
        asc=ord,
        chr=chr,
        uppercase=str.upper,
        mid=lambda s, i, n: s[i : i + n],
        left=lambda s, n: s[:n],
        right=lambda s, n: s[len(s) - n :],
        compare=lambda s, t: (s > t) - (s < t),
        pos=str.find,
        length=len,
    )
    exec("\n".join(lines), ns)
    return ns["evaluate"]


if sys.argv[1:2] == ["--forms"]:
    from collections import defaultdict

    rules = ET.parse(sys.argv[2]).getroot()

    def transform(rule, choice, enabled=1):
        parent = rules.find(f"thing[@id='{rule}']")
        chosen = {}
        if choice:
            form = rules.find(f"thing[@id='{choice}']")
            chosen = dict(name=form.get("name"), tags={tag.get("tag") for tag in form.findall("tag[@group='Custom']")})
            assert rule in chosen["tags"]
        armor = [dict(tags={"EquipType.Armor", tag}, gWeight=25)
                 for tag in ("ArmorCateg.Slows", "Ability.iWild", "thingid.mNatural")]
        armor.append(dict(tags={"EquipType.Shield"}, gWeight=10))
        sheet = defaultdict(int)
        fields = dict(name=parent.get("name"), pIsOn=enabled, pChosen=chosen, armor=armor, sheet=sheet, hero_tags=set())
        tags, grants = set(), defaultdict(list)
        events = parent.findall("eval") + parent.findall("bootstrap/containerreq")
        phases = ["First", "PreLevel", "Render"]
        for event in sorted(events, key=lambda e: (phases.index(e.get("phase")), int(e.get("priority")))):
            if event.tag == "eval":
                translate(event.text, event.get("phase"))(fields, tags, sheet, {}, None, False, {}, True, [], [])
            elif fields["hero_tags"].intersection(re.findall(r"hero#Custom\.(\w+)", event.text)):
                grant = next(b for b in parent.findall("bootstrap") if event in b)
                grants[grant.get("thing")].append({a.get("group"): a.get("tag") for a in grant.findall("autotag")})
        return sheet, grants, armor

    for selected, enabled in [(None, 1), ("t20B1Leo", 0)]:
        sheet, grants, armor = transform("pT20Beast1", selected, enabled)
        assert not sheet and not grants and armor[0]["gWeight"] == 25
    sheet, grants, armor = transform("pT20Beast1", "t20B1Leo")
    assert sheet == dict(tSize=0, Speed=30, aSTR=2, mNatural=2, xClimb=20)
    assert grants["wClaw"] == [dict(Value="2", wMain="1d3_3")]
    assert grants["wBite"][0]["wMain"] == "1d6_5" and "xScent" in grants
    assert [a["gWeight"] for a in armor] == [0, 25, 25, 0]
    assert armor[0]["tags"] == {"EquipType.Armor", "Helper.NoArmor"}
    sheet, grants, _ = transform("pT20Beast1", "t20B1Bab")
    assert sheet["aDEX"] == 2 and grants["wBite"][0]["wMain"] == "1d4_4" and "xScent" not in grants
    assert transform("pT20Beast2", "t20B2Tig")[0]["aDEX"] == -2
    assert transform("pT20Beast3", "t20B3Voo")[1]["wClaw"] == [dict(Value="2", wMain="1d3_3")] * 2
    assert transform("pT20Beast4", "t20B4Dra")[0]["xFly"] == 30
    assert transform("pStyles", "stQuick")[0] == {"Initiative": 2}
    assert transform("pStyles", "stSharp")[0] == {"Attack": 1}
    sys.exit(0)


if sys.argv[1:2] == ["--adjustments"]:
    rules = ET.parse(sys.argv[2]).getroot()

    def apply(rule, fields, tags=(), parent=None):
        thing = rules.find(f"thing[@id='{rule}']")
        for script in thing.findall("eval"):
            run = translate(script.text, script.get("phase"))
            run(fields, tags, {}, {}, None, False, parent, True, [], [])

    bow = dict(Bonus=3, wRanAtk=12, wNumAttTbl=[3], livename="Bow")
    fields = dict(pIsOn=0, pChosen=bow, pAdjust=-2)
    apply("pT20WBon", fields)
    assert bow["Bonus"] == 3
    fields["pIsOn"] = 1
    apply("pT20WBon", fields)
    assert bow["Bonus"] == 1
    apply("pT20WBon", dict(fields, pChosen={}))
    apply("pT20Volley", fields)
    assert bow["livename"] == "Bow"
    apply("pT20Volley", fields, {"fRapidShot"})
    assert bow["livename"] == "Bow [RS +10/+10/+5/+0H]"
    for enabled, active in [(0, 1), (1, 0), (1, 1)]:
        stats = dict.fromkeys(["Attack", "Damage", "skBluff", "AllKnow", "skPercep", "skSenseMot", "skSurvival"], 0)
        child = dict(abilActive=active, actUser=4, sheet=stats)
        apply("aT20Enemy", child, parent=dict(pIsOn=enabled, pSource="Giants"))
        assert set(stats.values()) == {4 if enabled and active else 0}
        if active and enabled:
            assert child["livename"] == "Against Giants +4"
    sys.exit(0)


def fixed(ids):
    pool = list(range(54))
    it = iter(ids)

    def gen(n):
        assert len(pool) == n
        i = pool.index(next(it))
        pool.pop(i)
        return i

    return gen


def harness(doc, *, publishes_source=False):
    def timing(script):
        phase = script.get("phase")
        return ("Pre-levels" if phase == "PreLevel" else phase) + "/" + script.get("priority")

    visibility = [g.text.split(".")[-1] for g in doc[0].findall("bootstrap/containerreq")]
    jobs = sorted(
        [
            (
                ("First", "PreLevel", "Render").index(e.get("phase")),
                int(e.get("priority")),
                i,
                translate(e.text, timing(e)),
            )
            for i, item in enumerate(doc)
            for e in item.findall("eval")
        ]
    )

    def initial(duration="DRAW"):
        fs = [
            {
                v.get("field"): (
                    int(v.get("value")) if v.get("field") in ("pIsOn", "pAdjust", "pUsePicks") else v.get("value")
                )
                for v in t.findall("fieldval")
            }
            for t in doc
        ]
        assert all(f["pSource"] == doc[0].get("name") for f in fs)
        fs[0].update(pDuration=duration)
        fs[0].setdefault("pAdjust", 0)
        if publishes_source:
            fs[0].update(pChosen="", pModeTable=["", ""], pMode=0)
        return fs

    def run(fs, a="LG", rng=None, loading=False, existing=0, catalog=(("Harrowing", "mockID"),), debug=None):
        if debug is None:
            debug = []
        i = alignments.index(a)
        tags = {"Lawful NeutralLC Chaotic".split()[i % 3], "Good NeutralGE Evil".split()[i // 3]}

        def unexpected(n):
            raise AssertionError("Unexpected reroll")

        pen = {k: 0 for k in rolls}
        luck = {k: existing for k in rolls}
        fs[0].pop("info", None)
        for f in fs:
            f["shown"] = True
        for _, _, idx, e in jobs:
            if idx and visibility[idx - 1] not in tags:
                fs[idx]["shown"] = False
                continue
            e(fs[idx], tags, pen, luck, rng or unexpected, int(loading), fs[0], int(idx != 0), catalog, debug)
        if not publishes_source:
            assert all(f["pSource"] == doc[0].get("name") for f in fs)
        return list(pen.values()), list(luck.values())

    return initial, run


bundle = ET.parse("output/Type20-Check-DSL.user").getroot()
assert bundle.tag == "document" and bundle.get("signature") == "Hero Lab Data"
probe = bundle.findall("thing[@compset='InPlay']")
assert len(bundle) == 4 and len(probe) == 1
assert probe[0].get("id") == "pT20Check"
order = ["fieldval", "tag", "bootstrap", "eval"]
for item in bundle:
    elements = [node.tag for node in item]
    assert elements == sorted(elements, key=order.index)
ability = bundle.find("thing[@compset='Ability']")
assert ability.get("id") == probe[0].find("bootstrap").get("thing")
assert probe[0].findtext("bootstrap/containerreq") == "fieldval:pIsOn"
assert ability.find("tag[@tag='Activation']") is not None
assert ability.find("tag[@group='ChooseSrc1']").get("tag") == "Thing"
options = bundle.findall("thing[@compset='SelectHelp']")
assert [o.get("name") for o in options] == ["Card 1", "Card 2"]
a, b = [o.get("id") for o in options]
assert {x.get("thing") for x in probe[0].findall("bootstrap")} == {ability.get("id"), a, b}
assert probe[0].find("fieldval[@field='pCandExpr']").get("value") == f"thingid.{a} | thingid.{b}"
assert probe[0].get("name") == "Type20 Check"
initial, run = harness(probe, publishes_source=True)
fs = initial()
prefix = re.search(r'T20 [0-9a-f]{8} pT20Check ', probe[0].find("eval[@phase='First']").text)[0]
for loading, enabled in [(0, 0), (1, 0), (0, 1), (0, 0), (1, 1)]:
    fs[0]["pIsOn"] = enabled
    before = fs[0].copy()
    debug = []
    assert run(fs, loading=loading, existing=3, debug=debug) == ([0] * 6, [3] * 6)
    label = "Type20 Check - " + ("ON" if enabled else "OFF")
    snapshot = "T20:" + prefix.split()[1] + f":{loading}{enabled}" * 3 + ":" + label.split()[-1]
    assert fs[0] == dict(before, shown=True, livename=label, abText=snapshot, pSource=snapshot)
    state = f" load={loading} on={enabled}"
    assert debug == [
        prefix + "First/50" + state,
        prefix + "Pre-levels/9900" + state,
        prefix + "Render/150000" + state + " label=" + label,
    ]
fs[0]["pSource"] = "Personal note"
run(fs)
assert fs[0]["pSource"] == "Personal note"
print("Simulated probe timing, load flags, checkbox labels and Source snapshots passed.")

cards = initial("")
editor = cards[0]
editor["pChosen"] = a
run(cards)
assert editor["pModeTable"] == ["Hammer", "Key"]
assert (editor["pMode"], editor["pAdjust"]) == (0, 1)
editor.update(pMode=1, pAdjust=1)
run(cards)
editor["pChosen"] = b
run(cards)
assert (editor["pMode"], editor["pAdjust"]) == (1, 2)
editor.update(pMode=0, pAdjust=2)
run(cards)
for slot, expected in [(a, (1, 1)), (b, (0, 2)), (a, (1, 1))]:
    editor["pChosen"] = slot
    run(cards)
    assert (editor["pMode"], editor["pAdjust"]) == expected
    run(cards, loading=True)
    assert (editor["pMode"], editor["pAdjust"]) == expected
print("Card switch restored both suit and bonus in the simulation.")

script = ability.find("eval")
evaluate = translate(script.text, "Pre-levels/10000")
for first, second in [(a, b), (b, a)]:
    owner = dict(editor, pIsOn=1)

    def choose(selection, active, loading=0):
        fields = {"usrChosen1": selection, "abilActive": active}
        evaluate(fields, set(), {}, {}, None, loading, owner, 1, (), [])
        return fields

    assert choose("", 1)["abilActive"] == 0
    effect = "Reflex +1" if first == a else "Attack +2"
    assert choose(first, 0)["livename"] == "Type20 ON - 0 used - READY " + effect
    activated = choose(first, 1)
    assert activated["abilActive"] == 1
    assert activated["livename"] == "Type20 ON - 0 used - ACTIVE " + effect
    assert choose(first, 0, loading=1)["abilActive"] == 1
    assert choose(second, 0)["usrCandid1"] == "thingid." + second
    assert choose(first, 1)["abilActive"] == 0
    assert choose(first, 0)["livename"] == "Type20 ON - 1 used - USED " + effect
    assert choose(second, 1)["abilActive"] == 1
    assert choose(second, 0)["livename"] == "Type20 ON - 2 USED"
    assert owner["pDuration"].endswith("XX") and choose(second, 1)["abilActive"] == 0
    reset = initial(owner["pDuration"])
    run(reset)
    assert reset[0]["pDuration"] == editor["pDuration"]
    owner.update(pIsOn=1, pDuration="Personal note")
    choose(first, 1)
    assert owner["pDuration"] == "Personal note"

print("Two mock choices passed in both orders, including reload, filtering, reuse and reset.")
if sys.argv[1:] == ["--probe-only"]:
    sys.exit(0)


doc = ET.parse(Path("dist/Type20-legacy.user")).getroot()
assert doc.tag == "document" and doc.get("signature") == "Hero Lab Data"
master, *children = doc
assert master.get("name") == "Harrowing" and master.get("uniqueness") == "useronce"
assert len(children) == 9 and len({x.get("id") for x in doc}) == 10
assert all(x.get("compset") == "InPlay" for x in doc)
assert doc.findall("editthing") == []
assert len(master.findall("bootstrap")) == 9
for i, (item, b) in enumerate(zip(children, master.findall("bootstrap")), 1):
    assert item.get("id") == b.get("thing") and b.find("autotag").get("tag") == "AdjSpell"
    g = b.find("containerreq")
    assert (
        g.get("phase") == "First"
        and int(g.get("priority")) == 99
        and g.text == "hero#Custom.TsHrow" + str(i)
    )


assert len(doc.findall("thing/eval")) == 31
initial, run = harness(doc)
tested = 0
for i, a in enumerate(alignments):
    for opp in [0, 2, 6, 8] if a == "N" else [8 - i]:
        for first in range(54):
            cards = [(first + 5 * j) % 54 for j in range(9)]
            fs = initial(alignments[opp] if a == "N" else "DRAW")
            pen, luck = run(fs, a, fixed(cards))
            expected = "".join(
                "ARFSWC"[k // 9] + ("-" if k % 9 == opp else "2" if k % 9 == i else "1")
                for k in cards
            )
            assert fs[0]["pDuration"][9:] == expected
            assert fs[0]["info"] == "SpInfo.mockID"
            assert [f["pIsOn"] for f in fs[1:]] == [int(k % 9 == opp) for k in cards]
            assert pen == [-sum(k % 9 == opp and k // 9 in (j, 5) for k in cards) for j in range(6)]
            assert luck == [0] * 6
            fs = json.loads(json.dumps(fs))
            assert run(fs, a, loading=True) == (pen, luck)
            assert run(fs, a) == (pen, luck)
            tested += 1
print(tested, "alignment/opposition/first-card cases, no rerolls given restored user fields")
fs = initial()
run(fs, "N")
assert fs[0]["pDuration"] == "DRAW" and "Duration" in fs[0]["livename"]
for cat in ((), (("Other", "other"),), (("Harrowing", "one"), ("Harrowing", "two"))):
    run(fs, "N", catalog=cat)
    assert "info" not in fs[0]
fs[0]["pDuration"] = "CE"
run(fs, "N", fixed(range(9)))
assert fs[0]["pDuration"][9:] == "A1A1A1A1A2A1A1A1A-"
# Two identical one-use bonuses, four positive cards, five penalties.
fs = initial()
pen, luck = run(fs, rng=fixed([1, 2, 8, 9, 17, 26, 45, 53, 35]))
assert pen == [-2, -2, -2, -2, -1, -1]
assert fs[0]["pDuration"] == "RRP RPPRPP".replace(" ", "") + "A1A1A-R2R-F-C2C-S-"
fs[1]["pIsOn"] = 1
assert run(fs) == (pen, [1, 0, 0, 0, 0, 0])
assert "ACTIVE" in fs[1]["livename"] and "READY" in fs[2]["livename"]
fs[2]["pIsOn"] = 1
run(fs)
assert fs[2]["pIsOn"] == 0
fs[0]["pIsOn"] = 0
assert run(fs) == ([0] * 6, [0] * 6)
fs[0]["pIsOn"] = 1
assert run(fs) == (pen, [1, 0, 0, 0, 0, 0])
fs[1]["pIsOn"] = 0
assert run(fs) == (pen, [0] * 6)
assert not fs[1]["shown"] and fs[2]["shown"]
run(fs)
assert not fs[1]["shown"]
fs[0]["pAdjust"] = 1
run(fs)
assert "USED" in fs[1]["livename"] and "READY" in fs[2]["livename"] and fs[1]["shown"]
assert "#1 Attack +1" in fs[0]["abText"]
fs[1]["pIsOn"] = 1
fs[3]["pIsOn"] = 0
assert run(fs) == (pen, [0] * 6)
assert fs[3]["pIsOn"] == 1 and fs[1]["pIsOn"] == 0
print("History", fs[0]["livename"], fs[0]["abText"])
for f in fs[1:]:
    print(f["pIsOn"], f["livename"])
for i in [2, 4, 7]:
    fs[i]["pIsOn"] = 1
    expected = {2: [1, 0, 0, 0, 0, 0], 4: [0, 2, 0, 0, 0, 0], 7: [2] * 6}[i]
    assert run(fs) == (pen, expected)
    assert run(fs, existing=3) == (pen, [3] * 6)
    fs = json.loads(json.dumps(fs))
    assert run(fs, loading=True) == (pen, expected)
    fs[i]["pIsOn"] = 0
    assert run(fs) == (pen if i != 7 else [0] * 6, [0] * 6)
assert "Ended" in fs[0]["livename"]
assert all("USED" in f["livename"] or "ENDED" in f["livename"] for f in fs[1:])
fs[0]["pAdjust"] = 0
run(fs)
assert not any(f["shown"] for f in fs[1:])
print("No spell edits. History, blocking reuse, pause, nonstacking, Crown and expiry passed.")

# Reopen a saved state written by the earlier rows generator.
fs = initial("XAPRPPRPP" + "A1A1A-R2R-F-C2C-S-")
assert run(fs, loading=True) == ([-2, -2, -2, -2, -1, -1], [1, 0, 0, 0, 0, 0])
assert not fs[1]["shown"] and fs[2]["pIsOn"] == 1
fs[2]["pIsOn"] = 0
run(fs)
assert fs[0]["pDuration"].startswith("XXP")

# Follow the bootstraps in the combined file. Each scenario has its own root and state.
bundle = ET.parse("dist/Type20-rows.user").getroot()
assert bundle.tag == "document" and bundle.get("signature") == "Hero Lab Data"
things = {item.attrib["id"]: item for item in bundle}
assert len(things) == len(bundle) == 9
assert set(things).isdisjoint(t.get("id") for t in doc)
claimed = set()
visibility = set()


def scenario(parent_id, count, helper="AdjSpell"):
    parent = things[parent_id]
    assert parent.find(f"tag[@group='Helper'][@tag='{helper}']") is not None
    parts = [parent]
    for boot in parent.findall("bootstrap"):
        assert boot.find(f"autotag[@group='Helper'][@tag='{helper}']") is not None
        tag = boot.find("containerreq").text
        assert tag not in visibility
        visibility.add(tag)
        child = things[boot.attrib["thing"]]
        assert any(f"delete[Helper.{helper}]" in e.text for e in child.findall("eval"))
        parts.append(child)
    assert len(parts) == count + 1
    for part in parts:
        assert part not in claimed
        claimed.add(part)
    return parts


training = scenario("pDrill", 3)
new_gift, gift = harness(scenario("pT20Gift", 4, "AdjConfer"))
assert claimed == set(bundle)

initial, run = harness(training)
fs = initial()
ongoing = ([0] * 6, [0, 0, 0, 0, 0, 3])
assert run(fs) == ongoing
assert "ONGOING +3 morale Initiative" in fs[1]["livename"]
assert fs[0]["pDuration"] == "PRRINABAB"
for slot in (2, 3):
    fs[slot]["pIsOn"] = 1
    assert run(fs) == ([-2, 0, 0, 0, 0, 0], ongoing[1])
    assert "ACTIVE -2 Attack" in fs[slot]["livename"]
    fs[slot]["pIsOn"] = 0
    assert run(fs) == ongoing
    assert not fs[slot]["shown"]
assert fs[0]["pDuration"].startswith("PXX")
assert "Ended" not in fs[0]["livename"]
fs[0]["pAdjust"] = 1
assert run(fs, loading=True) == ongoing
assert all("USED" in f["livename"] for f in fs[2:])
print("Restored prior state and independent manual example passed.")

fs = new_gift()
stacked = [-2, 0, 0, 0, 0, 0]
assert gift(fs) == (stacked, [0] * 6)
fs[3]["pIsOn"] = 1
assert gift(fs) == (stacked, [2] * 6)
assert gift(fs, existing=3) == (stacked, [3] * 6)
fs[4]["pIsOn"] = 1
gift(fs)
assert fs[4]["pIsOn"] == 0
fs[3]["pIsOn"] = 0
assert gift(fs) == (stacked, [0] * 6) and not fs[3]["shown"]
fs[4]["pIsOn"] = 1
assert gift(fs) == (stacked, [1, 0, 0, 0, 0, 0])
fs[4]["pIsOn"] = 0
assert gift(fs) == ([0] * 6, [0] * 6)
assert not any(row["shown"] for row in fs[1:])
fs[0]["pAdjust"] = 1
gift(fs, loading=True)
assert all(row["shown"] for row in fs[1:])
assert "Ended" in fs[0]["livename"]

print("Fixed and conferred row simulations passed.")

def pool_harness(path):
    doc = ET.parse(path).getroot()
    entities = ET.parse(Path(path).with_suffix(".aug")).getroot()
    things = {item.get("id"): item for item in doc.findall("thing")}
    master = next(t for t in things.values() if t.find("child") is not None)
    entity = entities.find(f"entity[@id='{master.find('child').get('entity')}']")
    panel = doc.find(f"panel[@id='{entity.get('form')}']")
    assert panel.get("entity") == entity.get("id")
    layout = doc.find(f"layout[@id='{panel.find('layoutref').get('layout')}']")
    picks = [b.get("thing") for b in master.find("child")]
    refs = layout.findall("templateref")
    assert picks == [r.get("thing") for r in refs]
    cells = [r.get("thing") for r in refs if doc.find(
        f"template[@id='{r.get('template')}']/portal/incrementer") is not None]
    switches = list(set(picks) - set(cells))
    position = translate(layout.find("position").text, "Position")
    actions = [b.get("thing") for b in master.findall("bootstrap")]
    grant_limit = int(things[cells[0]].find("fieldval[@field='pMaximum']").get("value"))
    assert all(b.find("containerreq").text == "fieldval:pIsOn" for b in master.findall("bootstrap"))
    jobs = sorted(
        (e.get("phase"), int(e.get("priority")), key, translate(e.text, e.get("phase")))
        for key in [master.get("id"), *actions] for e in things[key].findall("eval")
    )

    def fresh(duration=""):
        root = dict(pDuration=duration, pIsOn=1, pAdjust=0)
        root.update({key: dict(pMode=0, pSource="", pDuration="", pAdjust=int(things[key].find(
            "fieldval[@field='pAdjust']").get("value"))) for key in picks})
        root.update({key: dict(abilActive=0) for key in actions})
        return root

    def run(root, a="LG", rng=None, loading=False, existing=0):
        i = alignments.index(a) if a else 0
        tags = {"Lawful NeutralLC Chaotic".split()[i % 3], "Good NeutralGE Evil".split()[i // 3]} if a else set()
        pen = dict.fromkeys(rolls, 0)
        luck = dict.fromkeys(rolls, existing)
        for action in actions:
            root[action]["shown"] = bool(root["pIsOn"])
            if not root["pIsOn"]:
                root[action]["abilActive"] = 0
        rendered = False
        for phase, _, key, evaluate in jobs:
            if phase == "Render" and not rendered:
                # Classic can clear captions and choice controls after an activation.
                # Every visible count must survive a refresh from the saved history.
                for action in actions:
                    root[action]["livename"] = things[action].get("name")
                for switch in switches:
                    root[switch]["abValue"] = 0
                rendered = True
            if key in actions and not root["pIsOn"]:
                continue
            evaluate(root.get(key, root), tags, pen, luck, rng, int(loading), root, 0,
                     [("Harrowing", "mockID")], [])
        for action in actions:
            if root[action]["shown"]:
                title = root[action]["livename"]
                assert re.search(r"\([1-9]/[1-9]\)$", title), title
                assert not re.search(r"\b(ON|OFF|READY|ACTIVE|SPENT|ONGOING|PAUSED)\b", title)
        if switches:
            switch, = switches
            position(root, set(), {}, {}, None, 0, {}, 0, (), [])
            visible = [key for key in cells if root[key]["visible"]]
            expected = cells if root[switch]["pAdjust"] else [k for k in cells if root[k]["pAdjust"]]
            assert visible == expected
            # Both the single list and the two-column editor must clear the footer.
            y = 100 if root[switch]['abValue'] >= 2 else 42
            editing = root[switch]["pAdjust"]
            columns = 2 if editing or sum(root[k]["pAdjust"] for k in cells) > grant_limit else 1
            for consumable in (True, False):
                group = [k for k in visible if ((k + "U") in actions) == consumable]
                if not any(((k + "U") in actions) == consumable for k in cells):
                    continue
                y += 32
                assert [(root[k]["left"], root[k]["top"]) for k in group] == [
                    (12 + i % columns * 220, y + i // columns * 32) for i in range(len(group))]
                y += max(1, (len(group) + columns - 1) // columns) * 32
            assert y <= root[switch]["height"] - 62
        return list(pen.values()), list(luck.values())

    return fresh, run, cells, actions


harrowing_path = "output/Type20-Harrowing-DSL.user"
fresh, run, cells, actions = pool_harness(harrowing_path)
assert len(cells) == 18 and len(actions) == 12
def press_button(f, label):
    trigger = ET.parse(harrowing_path).find(f".//action[@buttontext='{label}']/trigger")
    translate(trigger.text, "Trigger")(f["TsHEdit"], set(), {}, {}, None, 0, f, 0, (), [])

zero = [0] * 6
for i, a in enumerate(alignments):
    for opp in [0, 2, 6, 8] if a == "N" else [8 - i]:
        for first in range(54):
            cards = [(first + 5 * j) % 54 for j in range(9)]
            f = fresh("3 days")
            if a == "N":
                press_button(f, alignments[opp])
            result = run(f, a, fixed(cards))
            expected = [0] * 18
            for k in cards:
                expected[k // 9 * 3 + (2 if k % 9 == opp else int(k % 9 == i))] += 1
            assert [f[key]["pAdjust"] for key in cells] == expected
            assert [f[key]["shown"] for key in actions] == [
                bool(value) for j, value in enumerate(expected) if j % 3 != 2
            ]
            assert result == ([-sum(k % 9 == opp and k // 9 in (j, 5) for k in cards)
                               for j in range(6)], zero)
            assert f["info"] == "SpInfo.mockID" and f["pDuration"] == "3 days"
            assert run(json.loads(json.dumps(f)), a, loading=True) == result
            assert run(f, a) == result

f = fresh()
assert run(f, "N") == (zero, zero)
assert f["TsHEdit"]["pAdjust"] == 0 and "Choose an option above" in f["TsHEdit"]["livename"]
assert f["pDuration"] == "" and f["TsHEdit"]["abValue"] == 2
press_button(f, "LG")
run(f, "N", fixed(range(9)))
assert [f[c]["pAdjust"] for c in cells[:3]] == [7, 1, 1]

# Two Attack +1 uses, Reflex +2, Crown +2, five ongoing penalties.
f = fresh()
pen = [-2, -2, -2, -2, -1, -1]
assert run(f, rng=fixed([1, 2, 8, 9, 17, 26, 45, 53, 35])) == (pen, zero)
attack, reflex, crown = actions[0], actions[3], actions[-1]
assert f[cells[0]]["abText"] == "2 / 2"
assert f["livename"] == "Harrowing (4/4)"
assert f[attack]["livename"] == "Harrowing - Attack +1 (2/2)"
assert f[cells[2]]["abText"] == "-1" and f[cells[2]]["livename"] == "Attack"
original = f["TsHEdit"]["pDuration"]
f["TsHEdit"]["pAdjust"] = 1
assert run(f) == (pen, zero)
assert f["TsHEdit"]["abText"] == "9 / 9 assigned"
assert f[cells[2]]["livename"] == "Attack -1"
f["TsHEdit"]["pAdjust"] = 0
assert run(f) == (pen, zero)
assert f["TsHEdit"]["pDuration"] == original
f[attack]["abilActive"] = 1
assert run(f) == (pen, [1, 0, 0, 0, 0, 0])
assert f["TsHEdit"]["abValue"] == 1 and f["TsHEdit"]["livename"] == ""
assert f[cells[0]]["abText"].endswith("2 / 2  " + chr(149))
assert f[attack]["livename"] == "Harrowing - Attack +1 (2/2)"
f[reflex]["abilActive"] = 1
assert run(f) == (pen, [1, 0, 0, 0, 0, 0])
assert f[reflex]["abilActive"] == 0
f["pIsOn"] = 0
assert run(f) == (zero, zero)
assert f[cells[0]]["abText"].endswith("2 / 2") and chr(149) not in f[cells[0]]["abText"]
assert f[cells[2]]["abText"].endswith("-1") and "{text " in f[cells[2]]["abText"]
f["pIsOn"] = 1
assert run(f) == (pen, [1, 0, 0, 0, 0, 0])
f[attack]["abilActive"] = 0
assert run(f, loading=True) == (pen, [1, 0, 0, 0, 0, 0])
assert f[attack]["abilActive"]
f[attack]["abilActive"] = 0
assert run(f) == (pen, zero)
assert f[cells[0]]["abText"] == "1 / 2"
assert f[attack]["livename"] == "Harrowing - Attack +1 (1/2)"
assert f["livename"] == "Harrowing (3/4)"
assert run(f) == (pen, zero)
for key, expected in [(attack, [1, 0, 0, 0, 0, 0]), (reflex, [0, 2, 0, 0, 0, 0]), (crown, [2] * 6)]:
    f[key]["abilActive"] = 1
    assert run(f) == (pen, expected)
    assert run(f, existing=3) == (pen, [3] * 6)
    f[key]["abilActive"] = 0
    assert run(f) == (pen, zero)
    assert not f[key]["shown"]
    f[key]["abilActive"] = 1
    run(f)
    assert not f[key]["abilActive"]
assert f[cells[0]]["abText"].endswith("0 / 2") and "{text " in f[cells[0]]["livename"]
assert f["livename"] == "Harrowing (5 penalties)" and f[cells[2]]["abText"] == "-1"
f["pIsOn"] = 0
assert run(f) == (zero, zero)
assert f["livename"] == "Harrowing (5 penalties)"
f["pIsOn"] = 1
assert run(f, loading=True) == (pen, zero)
assert f["livename"] == "Harrowing (5 penalties)"
assert not any(f[key]["shown"] for key in actions)
assert f["pDuration"] == ""

# Execute the actual trigger. Reroll replaces grants and history, never duration or enabled state.
f.update(pDuration="8 days", pIsOn=0)
press_button(f, "Reroll")
assert run(f, rng=fixed(range(9))) == (zero, zero)
assert f["pIsOn"] == 0 and f["pDuration"] == "8 days" and f["livename"] == "Harrowing (8/8)"
f["pIsOn"] = 1
assert run(f) == ([-1, 0, 0, 0, 0, 0], zero)
f[attack]["abilActive"] = 1
assert run(f)[1][0] == 1
press_button(f, "Reroll")
assert run(f, rng=fixed([1,2,3,4,5,6,7,10,11])) == (zero, zero)
assert not f[attack]["abilActive"] and f["livename"] == "Harrowing (9/9)"
assert run(f) == (zero, zero)
assert f["pDuration"] == "8 days"
old_state = f["TsHEdit"]["pDuration"]
f["pDuration"], f["TsHEdit"]["pDuration"] = old_state, ""
assert run(f, loading=True) == (zero, zero)
assert not f["pDuration"] and f["TsHEdit"]["pDuration"] == old_state

# A paper reading can be entered even without an alignment.
f = fresh()
assert run(f, None) == (zero, zero)
f[cells[2]]["pAdjust"] = 1
assert run(f, None) == ([-1,0,0,0,0,0], zero)
assert "Add 8" in f["TsHEdit"]["livename"]
assert run(f, "N") == ([-1,0,0,0,0,0], zero)
assert "Add 8" in f["TsHEdit"]["livename"]
f[cells[0]]["pAdjust"] = 8
assert run(f, None) == ([-1,0,0,0,0,0], zero)
assert f[attack]["shown"] and f["livename"] == "Harrowing (8/8)"
for _ in range(8):
    f[attack]["abilActive"] = 1
    run(f, None)
    f[attack]["abilActive"] = 0
    assert run(f, None) == ([-1,0,0,0,0,0], zero)
assert f["livename"] == "Harrowing (1 penalty)"

# Legacy saved flags and edits that invalidate or remove the active pool.
f = fresh("XAPRPPRPP" + "A1A1A-R2R-F-C2C-S-")
assert run(f, loading=True) == (pen, [1, 0, 0, 0, 0, 0])
assert f[cells[0]]["abText"].endswith("1 / 2  " + chr(149))
assert f[attack]["livename"] == "Harrowing - Attack +1 (1/2)"
f[cells[0]]["pAdjust"] = 1
assert run(f) == (pen, zero)
f[cells[2]]["pAdjust"] += 1
assert run(f) == ([-3, *pen[1:]], zero)
assert f[cells[2]]["abText"] == "-2"
f[reflex]["abilActive"] = 1
assert run(f)[1][1] == 2
print("Pooled draws, migration, activation, pause, editing, stacking, reroll and persistent effects passed.")

# A fixed, manually ended adjustment reverses the lifetimes and uses morale.
fresh, run, cells, actions = pool_harness("dist/Type20-drill.user")
f = fresh()
assert run(f) == (zero, [0, 0, 0, 0, 0, 3])
assert len(actions) == 1
assert f[actions[0]]["livename"] == "Training drill - Attack -2 (2/2)"
assert f[cells[0]]["abText"] == "+3"
for _ in range(2):
    f[actions[0]]["abilActive"] = 1
    assert run(f) == ([-2, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 3])
    f[actions[0]]["abilActive"] = 0
    assert run(f) == (zero, [0, 0, 0, 0, 0, 3])
assert not f[actions[0]]["shown"] and f["livename"] == "Training drill (1 effect)"
print("Fixed pools with consumable penalties and persistent morale passed.")
