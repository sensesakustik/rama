"""Run every golden fixture through the desktop app's own code and save its results as the expected output."""
import glob
import json
import os
import sys
import time
from dataclasses import asdict

sys.path.insert(0, os.path.dirname(__file__))
from load_rama import load_rama

rama = load_rama()
ROOT = os.path.join(os.path.dirname(__file__), "..", "..", "tests", "golden")


def canon(data):
    walls = []
    for wd in data["walls"]:
        wd = dict(wd)
        wd["deductions"] = [rama.Deduction(**d) for d in wd["deductions"]]
        walls.append(rama.Wall(**wd))
    try:
        rows, groups, by_size, total_sheets, total_raw, total_laid, reuse_log, fab_sum, fab_det = rama.calculate_estimate(
            [], walls, data["fabric_master"])
        sales, purchase = rama.build_sales_and_purchase_rows(
            rows, fab_sum, data["colorline_mappings"], data["fabric_color_mappings"])
    except ValueError as ex:
        return {"error": str(ex)}
    return {
        "rows": [{
            "identity": rama.wall_identity(r["wall"]), "method": r["method"], "reuse_enabled": r["reuse_enabled"],
            "widths": r["widths"], "heights": r["heights"], "panel_count": r["panel_count"],
            "piece_rects": [list(p) for p in r["piece_rects"]], "piece_sizes": [list(p) for p in r["piece_sizes"]],
            "deductions": [asdict(d) for d in r["deductions"]], "deduction_area": r["deduction_area"],
            "gross_area": r["gross_area"], "laid_area": r["laid_area"], "sheet_area": r["sheet_area"],
            "wall_sheet_count": r["wall_sheet_count"], "reuse_count": r["reuse_count"],
            "full_sheet_cut_count": r["full_sheet_cut_count"], "custom_panel_count": r.get("custom_panel_count"),
        } for r in rows],
        "groups": [{
            "key_repr": repr(k), "sheets": g["sheets"], "raw_area": g["raw_area"], "laid_area": g["laid_area"],
            "wall_refs": g["wall_refs"], "thickness": g["thickness"], "reuse_enabled": g["reuse_enabled"],
            "sheet_layouts": [dict(sl, free=[list(f) for f in sl["free"]]) for sl in g["sheet_layouts"]],
        } for k, g in groups.items()],
        "cut_plan_order": [repr(k) for k, _ in sorted(groups.items(), key=lambda kv: str(kv[0]))],
        "by_size": [{"size": list(k), **v} for k, v in by_size.items()],
        "total_sheets": total_sheets, "total_raw_area": total_raw, "total_laid_area": total_laid,
        "reuse_log": reuse_log, "fabric_summary": fab_sum, "fabric_details": fab_det,
        "sales_rows": [list(r) for r in sales], "purchase_rows": [list(r) for r in purchase],
    }


os.makedirs(os.path.join(ROOT, "expected"), exist_ok=True)
for path in sorted(glob.glob(os.path.join(ROOT, "fixtures", "*.json"))):
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    t = time.perf_counter()
    result = canon(data)
    ms = (time.perf_counter() - t) * 1000
    name = os.path.basename(path)
    with open(os.path.join(ROOT, "expected", name), "w", encoding="utf-8", newline="\n") as f:
        json.dump(result, f)
    print(f"{name}: {'ERROR ' + result['error'] if 'error' in result else str(result['total_sheets']) + ' sheets'} ({ms:.0f} ms)")
