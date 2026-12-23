"""Dunia 3D (Blender) -> GLB untuk three.js.  python world.py <folder keluaran>
Semua koordinat ditulis dalam sistem three.js: x kanan, y atas, z ke arah kamera."""
import bpy, bmesh, sys, os, math, random
import numpy as np
from mathutils import Vector
OUT = os.path.abspath(sys.argv[-1]); os.makedirs(OUT, exist_ok=True)
R = random.Random(7)
def B(x, y, z): return Vector((x, -z, y))

# ---------------------------------------------------------------- tekstur prosedural
def noise(n, f, seed):
    g = np.random.RandomState(seed).rand(f, f)
    t = np.linspace(0, f, n, endpoint=False); i = t.astype(int) % f; j = (i + 1) % f; u = t - np.floor(t); u = u * u * (3 - 2 * u)
    a = g[np.ix_(i, i)]; b = g[np.ix_(i, j)]; c = g[np.ix_(j, i)]; d = g[np.ix_(j, j)]
    return (a * (1 - u) + b * u) * (1 - u[:, None]) + (c * (1 - u) + d * u) * u[:, None]
def fbm(n, seed, f=4): return sum(noise(n, f * 2 ** k, seed + k) * 0.5 ** k for k in range(5)) / 1.94
def hexc(h): return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
def tex(name, kind, c1, c2, n=512):
    y, x = np.mgrid[0:n, 0:n] / n
    v = fbm(n, sum(map(ord, name)))
    fine = noise(n, 128, 3)
    if kind == "soil":   t = np.clip((v - .5) * 2.2 + .5 + (fine - .5) * .6, 0, 1)
    elif kind == "grass": t = np.clip((v - .5) * 2.0 + .5 + (noise(n, 256, 9) - .5) * .9, 0, 1)
    elif kind == "stone": t = np.clip((v - .5) * 1.7 + .5 + (fine - .5) * .5, 0, 1)
    elif kind == "wood":
        t = np.clip(.5 + .28 * np.sin((x * 46 + fbm(n, 5) * 9)) + (fine - .5) * .35 + (noise(n, 8, 2) - .5) * .6, 0, 1)
    else: t = np.clip(.5 + (v - .5) * .8 + (fine - .5) * .25, 0, 1)
    rgb = hexc(c1) * (1 - t[..., None]) + hexc(c2) * t[..., None]
    if kind == "wood":   # sambungan papan
        k = (x * 6) % 1; rgb *= np.where((k < .025), .45, 1.0)[..., None]
        rgb *= (0.88 + 0.24 * noise(n, 6, 11)[0, (x * n).astype(int)])[..., None]
    if kind == "stone":
        crack = np.abs(fbm(n, 31, 3) - .5) < .006
        rgb *= np.where(crack, .62, 1.0)[..., None]
        rgb *= np.where(noise(n, 200, 17) > .78, .86, 1.0)[..., None]
    img = bpy.data.images.new(name, n, n, alpha=True)
    img.pixels.foreach_set(np.dstack([rgb, np.ones((n, n))]).astype(np.float32).ravel()); img.pack(); return img

MATS = {}
def mat(name, color=None, t=None, rough=0.85, emit=None, strength=1.0):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; p = nt.nodes["Principled BSDF"]
    p.inputs["Roughness"].default_value = rough
    def lin(h): return tuple(((v / 12.92) if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for v in hexc(h)) + (1,)
    if t is not None:
        tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = t; nt.links.new(tn.outputs["Color"], p.inputs["Base Color"])
    else: p.inputs["Base Color"].default_value = lin(color)
    if emit:
        p.inputs["Emission Color"].default_value = lin(emit); p.inputs["Emission Strength"].default_value = strength
    MATS[name] = m; return m

# ---------------------------------------------------------------- pembentuk
def obj(name, verts, faces, m, parent=None, smooth=False, uvs=1.0):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me.materials.append(m)
    boxuv(o, uvs)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    if parent: o.parent = parent
    return o
def boxuv(o, s):
    me = o.data; uv = me.uv_layers.active or me.uv_layers.new()
    for p in me.polygons:
        n = p.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            a, b = [(co.y, co.z), (co.x, co.z), (co.x, co.y)][ax]
            uv.data[li].uv = (a * s, b * s)
def group(name):
    e = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(e); return e
def box(name, x, y, z, w, h, d, m, parent=None, ry=0.0, rz=0.0, bevel=0.012, uvs=0.6):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co.x *= w; v.co.y *= d; v.co.z *= h
    if bevel: bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, w / 4, h / 4, d / 4), segments=2, affect="EDGES")
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(m)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); boxuv(o, uvs)
    o.location = B(x, y, z); o.rotation_euler = (0, -rz, ry)
    if parent: o.parent = parent
    return o
def cyl(name, p0, p1, r0, r1, m, parent=None, n=12):
    a, b = B(*p0), B(*p1); d = b - a; u = d.orthogonal().normalized(); v = d.normalized().cross(u)
    vs = [a + (u * math.cos(t) + v * math.sin(t)) * r0 for t in np.linspace(0, 2 * math.pi, n, endpoint=False)]
    vs += [b + (u * math.cos(t) + v * math.sin(t)) * r1 for t in np.linspace(0, 2 * math.pi, n, endpoint=False)]
    fs = [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)] + [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
    return obj(name, vs, fs, m, parent, uvs=0.6)
def blob(name, x, y, z, rx, ry, rz, m, parent=None, sub=3, jit=0.0, smooth=True):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
    for v in bm.verts:
        k = 1 + R.uniform(-jit, jit); v.co = Vector((v.co.x * rx * k, v.co.y * rz * k, v.co.z * ry * k))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(m)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); boxuv(o, 0.7); o.location = B(x, y, z)
    if parent: o.parent = parent
    return o
def text(name, s, x, y, z, size, m, parent=None):
    cu = bpy.data.curves.new(name, "FONT"); cu.body = s; cu.size = size; cu.align_x = "CENTER"; cu.align_y = "CENTER"; cu.extrude = 0.008; cu.offset = size * 0.018
    o = bpy.data.objects.new(name + "_c", cu); bpy.context.scene.collection.objects.link(o)
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); bpy.data.objects.remove(o)
    me.materials.clear(); me.materials.append(m)
    t = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(t); t.location = B(x, y, z); t.rotation_euler = (math.pi / 2, 0, 0)
    if parent: t.parent = parent
    return t

# ---------------------------------------------------------------- raksasa batu
def giant(name, m, parent):
    """patung 3 m telentang, kepala di -x, dasar punggung di y=0"""
    bm = bmesh.new()
    def ball(c, rx, ry, rz):
        t = bmesh.new(); bmesh.ops.create_icosphere(t, subdivisions=3, radius=1)
        for v in t.verts: v.co = Vector((v.co.x * rx, v.co.y * rz, v.co.z * ry)) + B(*c)
        me = bpy.data.meshes.new("t"); t.to_mesh(me); t.free(); bm.from_mesh(me); bpy.data.meshes.remove(me)
    def limb(a, b, ra, rb):
        n = int(max(8, (Vector(b) - Vector(a)).length / (min(ra, rb) * 0.3)))
        for i in range(n + 1):
            k = i / n; c = Vector(a).lerp(Vector(b), k); r = ra + (rb - ra) * k; ball(tuple(c), r, r, r)
    ball((-1.24, .24, 0), .23, .20, .19)                                      # kepala
    limb((-1.08, .2, 0), (-.95, .2, 0), .11, .12)
    ball((-.66, .22, 0), .38, .20, .34); ball((-.28, .19, 0), .34, .16, .26); ball((.04, .19, 0), .26, .17, .29)
    limb((-.78, .2, -.33), (-.28, .14, -.45), .12, .09); limb((-.28, .14, -.45), (.22, .11, -.44), .09, .065)
    limb((-.78, .2, .33), (-.36, .17, .42), .12, .09); limb((-.36, .17, .42), (-.14, .37, .08), .085, .065)
    ball((.3, .09, -.44), .11, .05, .08); ball((-.1, .37, -.0), .12, .05, .09)
    limb((.08, .18, -.16), (.72, .17, -.19), .16, .11); limb((.72, .17, -.19), (1.42, .1, -.14), .11, .07)
    limb((.08, .2, .16), (.68, .27, .2), .16, .11); limb((.68, .27, .2), (1.34, .13, .02), .11, .07)
    for fx, fz in ((1.5, -.17), (1.42, .06)):
        ball((fx, .2, fz), .1, .2, .11)
        for k_, (dz, r_) in enumerate(((-.075, .05), (-.022, .04), (.022, .036), (.058, .032), (.09, .028))): ball((fx + .02, .4 - .012 * k_, fz + dz), r_, r_ * 1.2, r_ * .8)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me.materials.append(m)
    md = o.modifiers.new("r", "REMESH"); md.mode = "VOXEL"; md.voxel_size = 0.022
    sm = o.modifiers.new("s", "SMOOTH"); sm.factor = 0.5; sm.iterations = 5
    dg = bpy.context.evaluated_depsgraph_get(); me2 = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me2
    for p in me2.polygons: p.use_smooth = True
    boxuv(o, 0.8); o.parent = parent
    dk = mat("ukir", "#5a5348", rough=1)
    for sz in (-1, 1):   # mata tertutup + alis (wajah menghadap atas)
        cyl("mata", (-1.29, .432, sz * .035), (-1.27, .44, sz * .105), .012, .008, dk, o.parent)
        cyl("alis", (-1.35, .425, sz * .02), (-1.34, .425, sz * .12), .016, .011, m, o.parent)
    cyl("hidung", (-1.3, .43, 0), (-1.19, .47, 0), .022, .038, m, o.parent)
    cyl("mulut", (-1.11, .41, -.055), (-1.11, .41, .055), .012, .012, dk, o.parent)
    return o

def export(fn):
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, fn), export_format="GLB", export_yup=True, export_apply=True, export_image_format="JPEG", export_jpeg_quality=82)
    print("glb", fn, os.path.getsize(os.path.join(OUT, fn)) // 1024, "KB", flush=True)
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); MATS.clear()

# ================================================================ LADANG CARDIFF
def farm():
    reset()
    grass = mat("rumput", t=tex("grass", "grass", "#47692a", "#a2b14c"))
    soil = mat("tanah", t=tex("soil", "soil", "#4a2f1c", "#96673e"))
    dirt = mat("jalan", t=tex("path", "soil", "#7a5a38", "#c09a66"))
    wood = mat("kayu", t=tex("wood", "wood", "#6a4426", "#b98a54"))
    redw = mat("kayu_merah", t=tex("redw", "wood", "#6e2018", "#b0442f"))
    white = mat("kayu_putih", t=tex("whitew", "wood", "#bfb4a0", "#f4ecdc"))
    roof = mat("atap", t=tex("roof", "wood", "#33241f", "#6a4a3e"))
    stone = mat("batu", t=tex("stone", "stone", "#8d8574", "#d6cdb8"), rough=.9)
    iron = mat("besi", "#3a3a40", rough=.5)
    # tanah dengan lubang galian
    PX, PZ, DEPTH = 1.95, 0.95, 0.42
    xs = sorted(set([-60, -40, -28, -18, -12, -8, -5, -3.5, -PX - .12, -PX, PX, PX + .12, 3.5, 5, 8, 12, 18, 28, 40, 60]))
    zs = sorted(set([-60, -40, -28, -18, -12, -8, -5, -3, -PZ - .12, -PZ, PZ, PZ + .12, 3, 5, 8, 12, 20]))
    vs, idx = [], {}
    for j, z in enumerate(zs):
        for i, x in enumerate(xs):
            inside = abs(x) <= PX and abs(z) <= PZ
            idx[i, j] = len(vs); vs.append(B(x, -DEPTH if inside else 0.0, z))
    gf, sf = [], []
    for j in range(len(zs) - 1):
        for i in range(len(xs) - 1):
            f = (idx[i, j], idx[i, j + 1], idx[i + 1, j + 1], idx[i + 1, j])
            cx, cz = (xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2
            (sf if abs(cx) < PX + .2 and abs(cz) < PZ + .2 else gf).append(f)
    obj("tanah_rumput", vs, gf, grass, uvs=0.22); obj("lubang", vs, sf, soil, uvs=0.5)
    obj("halaman", [B(-4.5, .006, 1.2), B(4.5, .006, 1.2), B(3.2, .006, 7), B(-3.2, .006, 7)], [(0, 1, 2, 3)], dirt, uvs=0.3)
    for i in range(70):   # bongkah tanah di bibir lubang
        a = R.random() * 2 * math.pi; x = math.cos(a) * (PX + .25) * R.uniform(.95, 1.15); z = math.sin(a) * (PZ + .28) * R.uniform(.95, 1.15)
        x = max(-PX - .35, min(PX + .35, x * 1.15)); z = max(-PZ - .35, min(PZ + .3, z * 1.2))
        if z > PZ - .05 and abs(x) < 1.4: s = R.uniform(.025, .06)
        else: s = R.uniform(.05, .13)
        blob("bongkah", x, .02, z, s, s * .7, s, soil, sub=1, jit=.3, smooth=False)
    for k, (x, z, s) in enumerate(((-2.7, -1.3, .75), (-2.0, -1.8, .55), (2.75, -1.4, .7))):
        blob("gundukan", x, .02, z, s, s * .55, s * .8, soil, sub=3, jit=.09)
    g = group("raksasa"); o = giant("raksasa_badan", stone, g); g.location = B(0, -DEPTH + .02, 0)
    cover = group("tutup")   # tanah penutup (sebelum tergali) - hanya bagian kaki yang menyembul
    nx, nz = 44, 24; xs_ = np.linspace(-1.93, 1.33, nx); zs_ = np.linspace(-.93, .93, nz); bump = fbm(64, 77)
    def sm(k): k = min(1, max(0, k)); return k * k * (3 - 2 * k)
    cv_ = [B(float(x), -.44 + (.66 * sm((x + 1.93) / .7) * sm((1.36 - x) / .45) * max(0, 1 - (z / .93) ** 2) ** 1.15) + float(bump[j * 2, i] - .5) * .2 + float(bump[(i * 5) % 64, (j * 7) % 64] - .5) * .09, float(z)) for j, z in enumerate(zs_) for i, x in enumerate(xs_)]
    obj("urug", cv_, [(j * nx + i, (j + 1) * nx + i, (j + 1) * nx + i + 1, j * nx + i + 1) for j in range(nz - 1) for i in range(nx - 1)], soil, cover, smooth=True, uvs=.9)
    for i in range(90):
        s = R.uniform(.03, .09); zz_ = R.uniform(-.55, .55); blob("kerikil", R.uniform(-1.5, 1.0), .12 - .3 * zz_ * zz_, zz_, s, s * .7, s, soil, cover, sub=1, jit=.3, smooth=False)
    # lumbung
    def house(x, z, w, h, d, wall, ry=0.0):
        box("dinding", x, h / 2, z, w, h, d, wall, ry=ry)
        H = h + w * .34
        v = [B(x - w / 2 - .25, h, z + d / 2 + .2), B(x + w / 2 + .25, h, z + d / 2 + .2), B(x, H, z + d / 2 + .2), B(x - w / 2 - .25, h, z - d / 2 - .2), B(x + w / 2 + .25, h, z - d / 2 - .2), B(x, H, z - d / 2 - .2)]
        obj("atap", v, [(0, 2, 5, 3), (1, 4, 5, 2)], roof, uvs=.5)
        obj("amp", v, [(0, 1, 2), (3, 5, 4)], wall, uvs=.5)
        box("pintu", x, 1.0, z + d / 2 + .02, 1.3, 2.0, .06, wood)
        for sx in (-w * .32, w * .32):
            box("kusen", x + sx, h * .62, z + d / 2 + .02, .8, .9, .06, white)
            box("kaca", x + sx, h * .62, z + d / 2 + .06, .62, .72, .03, mat("kaca", "#2a3a4a", rough=.2))
            box("kisi", x + sx, h * .62, z + d / 2 + .09, .05, .72, .02, white); box("kisi2", x + sx, h * .62, z + d / 2 + .09, .62, .05, .02, white)
    house(-7.6, -15, 6.0, 3.6, 4.0, redw); house(8.6, -18, 4.6, 3.0, 3.6, white)
    def fence(x0, x1, z, step=1.5):
        n = int((x1 - x0) / step)
        for i in range(n + 1):
            x = x0 + i * step; cyl("tiang", (x, 0, z), (x + R.uniform(-.03, .03), 1.0 + R.uniform(-.06, .06), z), .06, .05, wood, n=8)
        for y in (.45, .82):
            for i in range(n): box("palang", x0 + i * step + step / 2, y + R.uniform(-.03, .03), z + .05, step + .08, .09, .04, wood, rz=R.uniform(-.02, .02))
    fence(-18, -3.2, -7.5); fence(3.2, 18, -7.5); fence(-3.2, 3.2, -10.5)
    bark = mat("batang", t=tex("bark", "wood", "#3a2a1c", "#6e5038"))
    leaves = [mat("daun%d" % i, t=tex("leaf%d" % i, "grass", a, b)) for i, (a, b) in enumerate((("#2f5222", "#7f9a35"), ("#7a5a18", "#d29a2e"), ("#6a2e16", "#c4602a")))]
    def tree(x, z, s, c):
        cyl("batang", (x, 0, z), (x, 2.2 * s, z), .24 * s, .14 * s, bark)
        for _ in range(9):
            blob("tajuk", x + R.uniform(-1, 1) * s, (2.7 + R.uniform(-.4, 1.1)) * s, z + R.uniform(-.7, .7) * s, .85 * s, .75 * s, .8 * s, leaves[c], sub=3, jit=.13)
    for x, z, s, c in ((-6.0, -10, 1.15, 1), (5.6, -11, 1.0, 2), (-13, -13, 1.3, 0), (13, -12, 1.2, 1), (2.0, -21, 1.3, 0), (-2.6, -24, 1.1, 2), (17, -24, 1.6, 0), (-18, -22, 1.5, 0), (-12, 2, 1.1, 2), (12, 0, 1.2, 0)):
        tree(x, z, s, c)
    for i in range(40): tree(-46 + i * 2.35 + R.uniform(-1, 1), -38 + R.uniform(-4, 3), R.uniform(.9, 1.6), R.choice([0, 0, 1, 2]))
    for i, (x, z, s, h, c) in enumerate(((-34, -58, 24, 9, "#6c8a6a"), (6, -66, 30, 12, "#7a93a0"), (40, -56, 22, 8, "#6c8a6a"), (-58, -40, 20, 10, "#5f7d52"), (58, -38, 20, 9, "#5f7d52"))):
        blob("bukit", x, -1.5, z, s, h, s * .5, mat("bukit%d" % i, c), sub=4, jit=.025)
    # gerobak & perkakas
    cart = group("gerobak")
    box("bak", 0, .72, 0, 1.9, .08, .95, wood, cart)
    for zz in (-.47, .47): box("sisi", 0, .9, zz, 1.9, .28, .05, wood, cart)
    box("peti", -.1, 1.05, 0, 1.5, .55, .75, mat("peti", t=tex("crate", "wood", "#8a6a3a", "#d0a866")), cart)
    for xx in (-.62, .42): box("lis", xx, 1.05, .39, .07, .57, .03, iron, cart)
    for xx in (-.62, .62):
        for zz in (-.56, .56):
            for i in range(20):
                a, b = i / 20 * 2 * math.pi, (i + 1) / 20 * 2 * math.pi
                cyl("velg", (xx + .4 * math.cos(a), .4 + .4 * math.sin(a), zz), (xx + .4 * math.cos(b), .4 + .4 * math.sin(b), zz), .035, .035, iron, cart, n=6)
            for i in range(8):
                a = i / 8 * 2 * math.pi; cyl("jari", (xx, .4, zz), (xx + .4 * math.cos(a), .4 + .4 * math.sin(a), zz), .02, .02, wood, cart, n=6)
    cyl("tuas", (.95, .7, 0), (2.0, .35, 0), .045, .04, wood, cart)
    cart.location = B(-2.5, 0, -2.6)
    for x, z in ((3.3, -3.2), (3.95, -2.9), (-4.4, -3.6)):
        cyl("tong", (x, 0, z), (x, .8, z), .3, .3, wood, n=16)
        for y in (.12, .66): cyl("ring", (x, y, z), (x, y + .06, z), .312, .312, iron, n=16)
    for i, (x, y, z) in enumerate(((5.0, .3, -5.2), (5.9, .3, -5.4), (5.45, .9, -5.3), (-5.6, .3, -5.6))):
        box("jerami", x, y, z, .9, .6, .6, mat("jerami", t=tex("hay", "soil", "#a8842e", "#ead27a")), bevel=.12)
    # tenda pameran (terbuka di depan) + loket
    tent = group("tenda")
    canvas1 = mat("kain_putih", "#efe6d0"); canvas2 = mat("kain_merah", "#a8342c")
    for x in (-3.3, 3.3):
        for z in (-2.3, .2): cyl("tiang_tenda", (x, 0, z), (x, 3.1 if z < 0 else 2.9, z), .06, .05, wood, tent)
    n = 12
    for i in range(n):
        a, b = -3.45 + i * 6.9 / n, -3.45 + (i + 1) * 6.9 / n; m = canvas1 if i % 2 else canvas2
        obj("dinding_tenda", [B(a, 0, -2.4), B(b, 0, -2.4), B(b, 3.1, -2.35), B(a, 3.1, -2.35)], [(0, 1, 2, 3)], m, tent)
        obj("atap_tenda", [B(a, 3.1, -2.35), B(b, 3.1, -2.35), B(b * .93, 3.75, -1.0), B(a * .93, 3.75, -1.0)], [(0, 1, 2, 3)], m, tent)
        obj("atap_depan", [B(a * .93, 3.75, -1.0), B(b * .93, 3.75, -1.0), B(b, 2.95, .25), B(a, 2.95, .25)], [(0, 1, 2, 3)], m, tent)
        obj("rumbai", [B(a, 2.95, .26), B(b, 2.95, .26), B((a + b) / 2, 2.6, .27)], [(0, 1, 2)], m, tent)
    for x in np.linspace(-1.9, 1.9, 5):   # pagar tali depan lubang
        cyl("patok", (float(x), 0, 1.32), (float(x), .72, 1.32), .03, .03, wood, tent); blob("kepala_patok", float(x), .75, 1.32, .045, .045, .045, mat("emas", "#c89a32", rough=.35), tent, sub=2)
    for x in np.linspace(-1.9, .95, 4): cyl("tali", (float(x), .66, 1.32), (float(x) + .95, .66, 1.32), .016, .016, canvas2, tent, n=6)
    ink = mat("tinta", "#1b1622")
    booth = group("loket")
    for x in (-.55, .55): cyl("kaki", (x, 0, 0), (x, 2.45, 0), .05, .045, wood, booth)
    box("papan", 0, 2.45, .02, 1.5, .85, .07, white, booth)
    text("harga", "50 SEN", 0, 2.34, .07, .34, mat("merah", "#b02a20"), booth)
    text("lihat", "LIHAT RAKSASA", 0, 2.69, .07, .135, ink, booth)
    booth.location = B(1.45, 0, .55)
    lan = group("lentera")
    cyl("tiang_l", (0, 0, 0), (0, 1.25, 0), .03, .025, wood, lan)
    box("api", 0, 1.38, 0, .14, .2, .14, mat("api", "#ffd27a", emit="#ff9a20", strength=2.2), lan)
    box("topi_l", 0, 1.52, 0, .22, .05, .22, iron, lan)
    lan.location = B(.12, 0, -1.25)
    export("farm.glb")

# ================================================================ GEDUNG PERTUNJUKAN (NEW YORK)
def hall():
    reset()
    floor = mat("lantai", t=tex("floor", "wood", "#4a2c1a", "#8e5e36"), rough=.55)
    wall = mat("dinding", t=tex("paper", "plain", "#34495e", "#4c6682"))
    red = mat("tirai", "#9c1f24", rough=.7); gold = mat("emas", "#d2a138", rough=.35)
    wood = mat("kayu", t=tex("wood", "wood", "#5a3820", "#a87a48"))
    stone = mat("gips", t=tex("plaster", "stone", "#bcb6a8", "#f2eee2"), rough=.8)
    obj("lantai", [B(-14, 0, -8), B(14, 0, -8), B(14, 0, 14), B(-14, 0, 14)], [(0, 3, 2, 1)], floor, uvs=.3)
    obj("belakang", [B(-14, 0, -5), B(14, 0, -5), B(14, 9, -5), B(-14, 9, -5)], [(0, 1, 2, 3)], wall, uvs=.3)
    def curtain(x0, x1, z, h):
        n = 60; vs = []
        for i in range(n + 1):
            x = x0 + (x1 - x0) * i / n; zz = z + .16 * math.sin(i * 1.15); vs += [B(x, 0, zz), B(x, h, zz)]
        obj("tirai", vs, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)], red, smooth=True)
    curtain(-5.6, -2.5, -4.4, 6); curtain(2.5, 5.6, -4.4, 6)
    for i in range(13):
        x = -3.6 + i * .6; blob("lipit", x, 4.95, -4.3, .42, .42, .12, red, sub=3); blob("rumbai", x, 4.55, -4.2, .06, .09, .06, gold, sub=2)
    box("lis", 0, 5.4, -4.35, 11.4, .28, .2, gold)
    for x in (-6.2, 6.2):
        cyl("kolom", (x, 0, -4.2), (x, 5.4, -4.2), .28, .24, stone, n=24); box("alas", x, .15, -4.2, .8, .3, .8, gold)
    ink = mat("tinta", "#1b1622")
    box("spanduk", 0, 3.75, -4.1, 4.2, 1.0, .08, mat("krem", "#f2e6c4")); box("spanduk_lis", 0, 3.75, -4.14, 4.4, 1.2, .06, gold)
    text("judul", "RAKSASA ASLI!", 0, 3.78, -4.0, .46, mat("merah", "#a81e18"))
    g = group("tiruan")
    giant("tiruan_badan", stone, g); g.location = B(0, .78, -.9); g.rotation_euler = (math.radians(24), 0, 0)
    box("panggung", 0, .3, -1.0, 3.7, .6, 1.3, wood); box("kain_panggung", 0, .5, -.33, 3.75, .24, .05, red)
    for x in np.linspace(-1.7, 1.7, 9): blob("kancing", float(x), .5, -.29, .04, .04, .03, gold, sub=2)
    box("sandaran", 0, .78, -1.32, 3.5, .5, .2, wood)
    for x in (-2.6, 2.6):
        cyl("patok", (x, 0, .4), (x, .95, .4), .045, .045, gold); blob("bola", x, 1.0, .4, .08, .08, .08, gold, sub=2)
    for i in range(16):
        x = -5.2 + i * .69; y = 5.05 - .22 * math.sin((i % 4) / 4 * math.pi)
        obj("bendera", [B(x, y, -3.9), B(x + .5, y, -3.9), B(x + .25, y - .42, -3.9)], [(0, 2, 1)], [red, gold, mat("biru", "#244a8a")][i % 3])
    for x in (-3.2, 3.2):
        cyl("tiang_lampu", (x, 0, -2.6), (x, 2.2, -2.6), .04, .03, gold); blob("lampu", x, 2.35, -2.6, .16, .19, .16, mat("nyala", "#fff0c0", emit="#ffd070", strength=4), sub=3)
    export("hall.glb")

# ================================================================ RUANG SIDANG
def court():
    reset()
    floor = mat("lantai", t=tex("floor2", "wood", "#3e2616", "#7a5030"), rough=.5)
    wall = mat("plester", t=tex("wall", "plain", "#b9a988", "#d9ccab"))
    wood = mat("jati", t=tex("oak", "wood", "#4a2a14", "#8e5a2c"), rough=.55)
    gold = mat("emas", "#c89a32", rough=.35)
    obj("lantai", [B(-12, 0, -6), B(12, 0, -6), B(12, 0, 14), B(-12, 0, 14)], [(0, 3, 2, 1)], floor, uvs=.3)
    obj("tembok", [B(-12, 0, -4), B(12, 0, -4), B(12, 8, -4), B(-12, 8, -4)], [(0, 1, 2, 3)], wall, uvs=.25)
    for x in np.linspace(-6, 6, 13): box("panel", float(x), .9, -3.94, .92, 1.8, .08, wood, bevel=.03)
    box("lis", 0, 1.85, -3.9, 13, .14, .14, wood)
    sky = mat("langit_jendela", "#bfe0f4", emit="#a8d4f0", strength=1.4)
    for x in (-3.0, 3.0):
        box("kusen", x, 3.7, -3.95, 1.5, 2.9, .1, wood); box("kaca", x, 3.7, -3.89, 1.26, 2.66, .03, sky)
        box("k1", x, 3.7, -3.86, .07, 2.66, .03, wood)
        for y in (2.9, 3.7, 4.5): box("k2", x, y, -3.86, 1.26, .07, .03, wood)
    box("bingkai", 0, 3.9, -3.95, 1.2, 1.4, .08, gold); box("kanvas", 0, 3.9, -3.9, 1.0, 1.2, .03, mat("gelap", "#7a2a2a"))
    cyl("tegak", (0, 3.45, -3.84), (0, 4.35, -3.84), .025, .025, gold); cyl("lengan_t", (-.34, 4.25, -3.84), (.34, 4.25, -3.84), .02, .02, gold); box("dasar_t", 0, 3.43, -3.84, .36, .06, .04, gold)
    for sx in (-.34, .34):
        cyl("t1", (sx, 4.25, -3.83), (sx - .13, 3.9, -3.83), .008, .008, gold); cyl("t2", (sx, 4.25, -3.83), (sx + .13, 3.9, -3.83), .008, .008, gold); box("piring", sx, 3.88, -3.83, .32, .04, .04, gold)
    box("meja_hakim", 0, .65, -2.1, 3.2, 1.3, .8, wood, bevel=.04); box("atas", 0, 1.34, -2.05, 3.45, .1, 1.0, wood)
    for x in (-.95, 0, .95): box("relief", x, .66, -1.68, .75, .85, .05, wood, bevel=.02)
    cyl("palu_gagang", (.75, 1.42, -1.75), (1.15, 1.46, -1.7), .025, .025, wood); cyl("palu", (1.15, 1.46, -1.82), (1.15, 1.46, -1.58), .075, .075, wood)
    for side in (-1, 1):
        for i in range(5):
            x = side * (2.2 + i * .42); cyl("jeruji", (x, 0, .9), (x, .85, .9), .04, .04, wood, n=8)
        box("pegangan", side * 3.05, .9, .9, 2.0, .1, .14, wood)
    export("court.glb")

farm(); hall(); court()
