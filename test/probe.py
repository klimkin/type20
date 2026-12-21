"""Translate only our generated subset for smoke tests. Run on trusted build products only.
No Classic binary, UI, macro library or portfolio serialization is involved."""

import json
import re
from pathlib import Path
from xml.etree import ElementTree as ET

rolls = ["Attack", "svRef", "svFort", "AllSkills", "svWill", "Initiative"]
alignments = "LG NG CG LN N CN LE NE CE".split()


def expression(expr):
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
        if t in ("next", "endif", "nexteach"):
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
        elif t.startswith("foreach "):
            assert t == 'foreach thing in BaseSpell where "sLevel.3 & sSchool.Divination"'
            st = "for current in catalog:"
        elif t.startswith("perform assignstr"):
            assert t == 'perform assignstr["SpInfo." & sref]'
            st = "f['info']='SpInfo.'+sref"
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
        elif t.startswith("perform hero.assign[Custom."):
            st = "tags.add(" + repr(t.split(".")[-1].strip("]")) + ")"
        elif t in ("perform delete[Helper.AdjSpell]", "perform delete[Helper.AdjConfer]"):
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
    ns = dict(
        __builtins__={},
        timing=timing,
        str=str,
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


def fixed(ids):
    pool = list(range(54))
    it = iter(ids)

    def gen(n):
        assert len(pool) == n
        i = pool.index(next(it))
        pool.pop(i)
        return i

    return gen


doc = ET.parse(Path("output/Harrowing-DSL.user")).getroot()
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


def harness(doc, *, publishes_source=False):
    def timing(script):
        phase = script.get("phase")
        return ("Pre-levels" if phase == "PreLevel" else phase) + "/" + script.get("priority")

    visibility = [b.find("containerreq").text.split(".")[-1] for b in doc[0].findall("bootstrap")]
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
                    int(v.get("value")) if v.get("field") == "pIsOn" else v.get("value")
                )
                for v in t.findall("fieldval")
            }
            for t in doc
        ]
        assert all(f["pSource"] == doc[0].get("name") for f in fs)
        fs[0].update(pDuration=duration, pAdjust=0)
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
bundle = ET.parse("output/Type20-Check-DSL.user").getroot()
assert bundle.tag == "document" and bundle.get("signature") == "Hero Lab Data"
things = {item.attrib["id"]: item for item in bundle}
assert len(things) == len(bundle) == 20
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


probe = scenario("pT20Check", 0)
training = scenario("pT20Fix", 3)
new_gift, gift = harness(scenario("pT20Gift", 4, "AdjConfer"))
new_draw, draw = harness(scenario("pT20Draw", 9))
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

assert probe[0].get("name") == "Type20 Check"
initial, run = harness(probe, publishes_source=True)
fs = initial()
prefix = re.search(r'T20 [0-9a-f]{8} pT20Check ', probe[0].find("eval").text)[0]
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

fs = new_draw()
draw(fs, "N")
assert fs[0]["pDuration"] == "DRAW"
fs[0]["pDuration"] = "CE"
effects = draw(fs, "N", fixed(range(9)))
state = fs[0]["pDuration"]
assert state[9:] == "A1A1A1A1A2A1A1A1A-" and fs[0]["info"] == "SpInfo.mockID"
assert draw(fs, "N", loading=True) == effects and fs[0]["pDuration"] == state
print("Probe passed Check, Fixed, Conferred and Draw simulations.")
print(
    "Only simulated fields and tags. Classic UI, compilation, persistence and SpInfo lookup are unverified."
)
