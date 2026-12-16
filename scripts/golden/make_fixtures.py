"""Generate test projects for the golden tests (tests/golden/fixtures/*.json).

Random but repeatable (fixed seeds), plus a few hand-made cases. Walls are built the way the desktop
app's wall form builds them, so they look like real saved projects.
"""
import json
import os
import random
import sys

sys.path.insert(0, os.path.dirname(__file__))
from load_rama import load_rama

rama = load_rama()
OUT = os.path.join(os.path.dirname(__file__), "..", "..", "tests", "golden", "fixtures")
os.makedirs(OUT, exist_ok=True)

ALL_COLORS = [(s, v) for s, vals in rama.COLORLINE_CATALOG.items() for v in vals]
ALL_FABRICS = [(c, h, i) for c, heads in rama.FABRIC_CATALOG.items() for h, items in heads.items() for i in items]
PROJECT_COLORS = ["Ivory", "Graphite", "Sand", "Client Blue", "Walnut", "Mist"]


def make_mappings(rng):
    mappings = []
    for n in range(rng.randint(1, 5)):
        series, cname = rng.choice(ALL_COLORS) if rng.random() < 0.7 else ("", "")
        mappings.append({
            "drawing_code": f"D-{n + 1:02d}",
            "thickness": rng.choice(["9", "12", "12", "25"]),
            # Few project colours, so several drawing codes share one colour (a shared material pool).
            "project_color": rng.choice(PROJECT_COLORS[:3]),
            "series": series,
            "colorline_name": cname,
        })
    return mappings


def make_deductions(rng, width, height):
    deds = []
    for k in range(rng.choice([0, 0, 1, 1, 2, 3])):
        for _ in range(30):
            dw = rng.randint(100, max(100, min(width - 1, 2400)))
            dh = rng.randint(100, max(100, min(height - 1, 2400)))
            if dw >= width or dh >= height:
                continue
            left = rng.choice([0, rng.randint(0, width - dw), rng.randint(0, width - dw)])
            bottom = rng.choice([0, rng.randint(0, height - dh), rng.randint(0, height - dh)])
            if rng.random() < 0.3:  # snap to a common bay edge
                left = min(width - dw, (left // 1200) * 1200)
            d = rama.Deduction(f"Opening {k + 1}", dw, dh, left, bottom)
            try:
                rama.validate_deductions(rama.Wall("t", width, height, "Plain Panel", "", 1220, 2440), deds + [d])
            except ValueError:
                continue
            deds.append(d)
            break
    return deds


def make_wall(rng, ref, floor, room, mappings, fabric_names, sticky):
    roll = rng.random()
    if roll < 0.12:
        ptype = rng.choice(sorted(rama.CUSTOM_PRODUCTS))
    elif roll < 0.27:
        ptype = rng.choice(sorted(rama.CARA_TYPES))
    elif roll < 0.35:
        ptype = "Fabric Panel"
    else:
        ptype = rng.choice(["Plain Panel", "Plain Panel", "Print Panel", "Sculpt Panel"])
    width = rng.randint(150, 14000)
    height = rng.randint(300, 6500)
    custom = ptype in rama.CUSTOM_PRODUCTS
    if custom:
        sw, sh = (200, 2700) if ptype == "Arcstick A" else (1200, 2700)
        mapping = None
    else:
        sw, sh = rng.choice(rama.STANDARD_SIZES[:3]) if rng.random() < 0.8 else rng.choice(
            [rama.STANDARD_SIZES[3], rama.STANDARD_SIZES[4], (rng.randint(400, 1220), rng.randint(600, 3200))])
        mapping = rng.choice(mappings)
    method = "Continuous Layout" if ptype in rama.CARA_TYPES else sticky["method"]
    reuse = sticky["reuse"] and ptype not in rama.CARA_TYPES and not custom
    has_fabric = custom or ptype == "Fabric Panel" or (rng.random() < 0.15)
    fabric_name = rng.choice(fabric_names) if has_fabric and fabric_names else ""
    if has_fabric and not fabric_name:
        has_fabric = False
    w = rama.Wall(
        ref, width, height, ptype,
        (mapping.get("colorline_name") or mapping["project_color"]) if mapping else "",
        sw, sh, room, floor, method, reuse, make_deductions(rng, width, height), has_fabric, fabric_name,
        mapping["drawing_code"] if mapping else "", mapping["thickness"] if mapping else "",
        mapping["project_color"] if mapping else "", mapping.get("series", "") if mapping else "",
        mapping.get("colorline_name", "") if mapping else "",
    )
    return w


def as_json(walls, fabric_master, mappings, fabric_maps):
    from dataclasses import asdict
    return {
        "walls": [asdict(w) for w in walls],
        "fabric_master": fabric_master,
        "colorline_mappings": mappings,
        "fabric_color_mappings": fabric_maps,
    }


def random_project(seed):
    rng = random.Random(seed)
    mappings = make_mappings(rng)
    fabric_master, fabric_maps = {}, []
    for c, h, i in rng.sample(ALL_FABRICS, rng.randint(0, 3)):
        name = rama.fabric_display(c, h, i)
        fabric_master[name] = rng.choice([1400, 1450, 1500, 1800, 3000] + ([1250] if seed % 9 == 0 else []))
        if rng.random() < 0.5:
            fabric_maps.append({"fabric_name": name, "drawing_code": f"F-{len(fabric_maps) + 1:02d}",
                                "project_color": rng.choice(PROJECT_COLORS), "senses_color": h})
    walls = []
    floors = ["Ground Floor", "First Floor"][: rng.randint(1, 2)]
    for n in range(rng.randint(1, 22)):
        sticky = {"method": rng.choice(["Equal Division", "Continuous Layout"]), "reuse": rng.random() < 0.75}
        walls.append(make_wall(rng, f"W{n + 1}", rng.choice(floors), rng.choice(["Lobby", "Boardroom", "Studio"]),
                               mappings, list(fabric_master), sticky))
    return as_json(walls, fabric_master, mappings, fabric_maps)


def handmade():
    D, W = rama.Deduction, rama.Wall
    m = [{"drawing_code": "A1", "thickness": "12", "project_color": "Ivory", "series": "Standard Series", "colorline_name": "White"},
         {"drawing_code": "A2", "thickness": "12", "project_color": "Ivory", "series": "", "colorline_name": ""}]
    fabric = {"A+ | Soho | 100": 1500}
    walls = [
        # A window in the middle of one panel: the panel around it becomes a U/O shape (full sheet).
        W("Window", 3600, 2700, "Plain Panel", "White", 1220, 2740, "Lobby", "Ground Floor", "Equal Division", True,
          [D("Window", 600, 900, 300, 1000)], False, "", "A1", "12", "Ivory", "Standard Series", "White"),
        # A door from the floor spanning two bays.
        W("Door", 4800, 3000, "Plain Panel", "Ivory", 1220, 3040, "Lobby", "Ground Floor", "Continuous Layout", True,
          [D("Door", 1000, 2100, 1000, 0), D("Switch", 100, 100, 3000, 1200)], False, "", "A2", "12", "Ivory", "", ""),
        W("Cara", 5000, 2600, "Cara Brick", "White", 1220, 2740, "Lobby", "Ground Floor", "Continuous Layout", False,
          [], False, "", "A1", "12", "Ivory", "Standard Series", "White"),
        W("Slats", 3333, 3000, "Arcstick A", "", 200, 2700, "Studio", "Ground Floor", "Continuous Layout", False,
          [], True, "A+ | Soho | 100", "", "", "", "", ""),
        W("Plush", 2500, 2700, "Plush", "", 1200, 2700, "Studio", "Ground Floor", "Equal Division", False,
          [], True, "A+ | Soho | 100", "", "", "", "", ""),
        W("Fabric", 2400, 2400, "Fabric Panel", "White", 1220, 2440, "Studio", "Ground Floor", "Equal Division", True,
          [], True, "A+ | Soho | 100", "A1", "12", "Ivory", "Standard Series", "White"),
        W("No reuse", 2500, 2500, "Plain Panel", "White", 1220, 2440, "Studio", "Ground Floor", "Equal Division", False,
          [], False, "", "A1", "12", "Ivory", "Standard Series", "White"),
    ]
    yield "handmade-openings", as_json(walls, fabric, m, [{"fabric_name": "A+ | Soho | 100", "drawing_code": "F1", "project_color": "Grey", "senses_color": "Soho"}])

    # Over 250 pieces in one pool: the packer switches to its short list of strategies.
    big = [W(f"Hall {n + 1}", 12000, 6000, "Plain Panel", "White", 1220, 2440, "Hall", "Ground Floor",
             "Equal Division", True, [D("Vent", 400, 400, 700, 5000)] if n % 3 == 0 else [], False, "",
             "A1", "12", "Ivory", "Standard Series", "White") for n in range(12)]
    yield "handmade-large-pool", as_json(big, {}, m, [])

    # Errors the user can hit: a too-narrow Arcstick division, a piece wider than the fabric roll.
    yield "error-arcstick-narrow", as_json([W("Narrow", 50, 2000, "Arcstick A", "", 200, 2700, "R", "G", "Equal Division",
                                              False, [], True, "A+ | Soho | 100", "", "", "", "", "")], fabric, m, [])
    yield "error-fabric-too-wide", as_json([W("Wide", 2400, 2400, "Fabric Panel", "White", 1220, 2440, "R", "G", "Equal Division",
                                              True, [], True, "A+ | Soho | 100", "A1", "12", "Ivory", "", "White")],
                                           {"A+ | Soho | 100": 1000}, m, [])


for name, data in handmade():
    with open(os.path.join(OUT, f"{name}.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, indent=1)
for seed in range(1, 61):
    with open(os.path.join(OUT, f"random-{seed:02d}.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(random_project(seed), f, indent=1)
print("fixtures written to", os.path.normpath(OUT))
