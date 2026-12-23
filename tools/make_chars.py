"""Membuat aset karakter dari KODE DAN BAGIAN ASLI KIT (rig/parts + cast.paint_face), tanpa digambar ulang.
  python make_chars.py <folder stories/01-salted-cows di kit> <folder keluaran>"""
import sys, os, json, shutil
STORY = os.path.abspath(sys.argv[1]); OUT = os.path.abspath(sys.argv[2])
for p in ("rig", "chars", "", os.path.join("..", "..", "kit2")): sys.path.insert(0, os.path.join(STORY, p))
import toonparts as tp
from PIL import Image
from multiprocessing import Pool

ROLES = ["he", "hand1", "hand2", "hand3", "buyer", "x3", "x5", "x6", "x9", "x11", "x13", "x31", "x32", "e4"]
EXPR = {  # nilai dari tabel EXPR / MOUTH_P kit
 "smirk": dict(eo=.75, brow=-.03, mo_smile=.15, mo_wide=.95, mo_asym=.9, mo_open=0.0),
 "sly":   dict(eo=.55, brow=-.05, look=.6, mo_smile=.3, mo_wide=.95, mo_asym=.9, mo_open=0.0),
 "laugh": dict(eo=0.0, arc=1.0, brow=.05, mo_open=.62, mo_smile=.95, mo_wide=1.15, mo_asym=0.0),
 "grin":  dict(eo=0.0, arc=1.0, mo_open=.2, mo_smile=1.0, mo_wide=1.2, mo_asym=0.0, mo_teeth=1.0),
 "shock": dict(eo=1.0, ew=1.0, brow=.12, brow_lift=.08, mo_open=.62, mo_smile=0.0, mo_wide=.5, mo_asym=0.0),
 "shout": dict(eo=1.0, ew=.6, brow=-.08, mo_open=.85, mo_smile=-.25, mo_wide=1.05, mo_asym=0.0),
 "rage":  dict(eo=1.0, ew=.25, brow=-.2, red=.38, vein=True, sweat=True, mo_open=.7, mo_smile=-.4, mo_wide=1.0, mo_asym=0.0),
 "sad":   dict(eo=.8, ew=.3, brow=.14, mo_open=0.0, mo_smile=-.8, mo_wide=.9, mo_asym=0.0),
}
VAR = {"": {}, "_t": dict(mo_open=.34, mo_smile=.55), "_b": dict(eo=0.0, arc=-.6)}   # bicara, kedip

def job(role):
    d = os.path.join(OUT, role); os.makedirs(d, exist_ok=True)
    src = os.path.join(STORY, "rig", "parts", role)
    for f in os.listdir(src):
        if not f.endswith("_n.png"): shutil.copy(os.path.join(src, f), d)
    sp = tp.spec_of(role)
    for e, fp in EXPR.items():
        for v, ov in VAR.items():
            tp.paint_face(sp, 160, {**fp, **ov}, os.path.join(d, f"f_{e}{v}.png"))
    return role

if __name__ == "__main__":
    with Pool(2) as p:
        for r in p.imap_unordered(job, ROLES): print("ok", r, flush=True)
    json.dump(ROLES, open(os.path.join(OUT, "roles.json"), "w"))
