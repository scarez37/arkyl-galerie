#!/usr/bin/env python3
"""
Poche à douille géante (sculpture murale) + banc  ->  fichier IFC4 importable dans Revit.

Dépendances : numpy, scipy, shapely, ifcopenshell
Usage       : python3 poche_a_douille.py [chemin_de_sortie.ifc]

Repère (mètres, trièdre direct) : X = le long du mur (vers la droite quand on
regarde le mur), Y = vers l'intérieur du mur, Z = vertical. Le plan du mur est
Y = 0 ; le public est côté -Y, où se trouvent la sculpture et le banc. Sol : Z = 0.

Toutes les dimensions sont ESTIMÉES à partir de la photo (échelle prise sur la
porte, ~2,10 m). Ajuste les paramètres de la section « PARAMÈTRES » puis relance.
"""
import math
import sys
from pathlib import Path

import numpy as np
import shapely
from scipy.interpolate import PchipInterpolator
from scipy.spatial import Delaunay
from shapely.geometry import Point, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

# ───────────────────────────── PARAMÈTRES ──────────────────────────────
ALPHA = math.radians(24.5)            # inclinaison de l'axe de la poche / verticale
TIP = np.array([0.0, 0.0, 1.05])      # pointe de la douille (x, y, z)
WALL_GAP = 0.02                       # la sculpture est plaquée à 2 cm du mur
SEAT_TOP = 0.45                       # hauteur d'assise du banc
BENCH_X = (-0.30, 1.30)               # extrémités du banc le long du mur
BAG_S0, BAG_S1 = 0.42, 2.32           # début / fin de la poche le long de l'axe
NOZ_L = 0.60                          # longueur de la douille

# Couleurs (R, G, B) 0-1
COL = {
    "tissu": (0.96, 0.92, 0.68),
    "inox": (0.78, 0.80, 0.82),
    "creme_glacage": (0.97, 0.92, 0.66),
    "papier": (0.85, 0.66, 0.42),
    "chocolat": (0.35, 0.22, 0.16),
    "creme": (0.99, 0.97, 0.94),
    "cerise": (0.78, 0.10, 0.16),
    "visage": (0.23, 0.16, 0.13),
    "bois": (0.72, 0.53, 0.33),
    "acier": (0.66, 0.68, 0.70),
}
# ────────────────────────────────────────────────────────────────────────

D = np.array([math.sin(ALPHA), 0.0, math.cos(ALPHA)])    # axe de la poche
EU = np.array([math.cos(ALPHA), 0.0, -math.sin(ALPHA)])  # perpendiculaire, dans le plan du mur
# (EU, EV=+Y, D) est un trièdre direct


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# ─────────────────────────── profils de révolution ───────────────────────────
R_NOZ = PchipInterpolator([0, 0.12, 0.35, 0.60], [0.075, 0.095, 0.16, 0.25])
R_BAG = PchipInterpolator(   # cône évasé vers le haut, épaules rapides, nœud serré puis bouffant
    [0.42, 0.60, 0.90, 1.20, 1.45, 1.62, 1.76, 1.85, 1.91, 1.97, 2.07, 2.18, 2.26, 2.32],
    [0.17, 0.265, 0.36, 0.455, 0.53, 0.50, 0.385, 0.23, 0.13, 0.11, 0.145, 0.185, 0.19, 0.175],
)


def depth_ratio(s):
    """Rapport profondeur/largeur de la section : la poche est aplatie contre le mur."""
    return 0.62 + 0.40 * (1 - smoothstep(0.6, 1.3, s)) + 0.18 * smoothstep(1.95, 2.32, s)


def _to_world(s, u, v, yc):
    base = TIP + s[..., None] * D
    p = base + u[..., None] * EU
    p[..., 1] = np.maximum(yc + v, WALL_GAP)  # on tronque au plan du mur
    return p


def bag_xyz(S, T):
    """Surface de la poche (S, T broadcastables) -> points (…, 3)."""
    S, T = np.broadcast_arrays(np.asarray(S, float), np.asarray(T, float))
    r = R_BAG(S)
    rv = r * depth_ratio(S)
    amp = 0.10 * smoothstep(1.80, 1.95, S) + 0.16 * smoothstep(1.95, 2.32, S)
    mod = 1 + amp * np.cos(5 * T + 4.0 * np.clip(S - 1.88, 0, None))   # plis du nœud, torsadés
    u, v = r * mod * np.cos(T), rv * mod * np.sin(T)
    psi = -1.1 * smoothstep(1.88, 2.32, S)                              # torsion du haut
    u, v = u * np.cos(psi) - v * np.sin(psi), u * np.sin(psi) + v * np.cos(psi)
    tau = np.clip((S - 1.86) / 0.46, 0, 1)
    yc = WALL_GAP + 0.70 * rv + 0.32 * tau ** 2                         # le nœud bascule vers l'avant
    return _to_world(S, u, v, yc)


def nozzle_xyz(S, T):
    S, T = np.broadcast_arrays(np.asarray(S, float), np.asarray(T, float))
    r = R_NOZ(S)
    mod = 1 + 0.11 * (1 - smoothstep(0.0, 0.32, S)) * np.cos(12 * T)   # bord cranté « étoile »
    u, v = r * mod * np.cos(T), r * mod * np.sin(T)
    yc = WALL_GAP + 0.70 * r
    return _to_world(S, u, v, yc)


def bag_normal(S, T, e=1e-4):
    S, T = np.broadcast_arrays(np.asarray(S, float), np.asarray(T, float))
    dPs = bag_xyz(S + e, T) - bag_xyz(S - e, T)
    dPt = bag_xyz(S, T + e) - bag_xyz(S, T - e)
    n = np.cross(dPt, dPs)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


# ─────────────────────────────── maillages ───────────────────────────────
def signed_volume(V, F):
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    return float(np.einsum("ij,ij->i", a, np.cross(b, c)).sum() / 6.0)


def orient_closed(V, F):
    return (V, F[:, ::-1].copy()) if signed_volume(V, F) < 0 else (V, F)


def merge(shells):
    Vs, Fs, off = [], [], 0
    for V, F in shells:
        Vs.append(V)
        Fs.append(F + off)
        off += len(V)
    return np.vstack(Vs), np.vstack(Fs)


def tube_from_grid(P, cap0=None, cap1=None):
    """P : (n_anneaux, n_pts, 3), anneaux parcourus dans le sens trigo vu depuis +axe."""
    ns, nt, _ = P.shape
    V = [P.reshape(-1, 3)]
    j = np.arange(nt)
    F = []
    for i in range(ns - 1):
        a = i * nt + j
        b = i * nt + (j + 1) % nt
        c = (i + 1) * nt + (j + 1) % nt
        d = (i + 1) * nt + j
        F.append(np.stack([a, b, c], 1))
        F.append(np.stack([a, c, d], 1))
    n = ns * nt
    if cap0 is not None:                      # fond (normale -axe)
        V.append(cap0[None, :])
        k = j
        F.append(np.stack([np.full(nt, n), (k + 1) % nt, k], 1))
        n += 1
    if cap1 is not None:                      # dessus (normale +axe)
        V.append(cap1[None, :])
        base = (ns - 1) * nt
        k = j
        F.append(np.stack([np.full(nt, n), base + k, base + (k + 1) % nt], 1))
    return orient_closed(np.vstack(V), np.vstack(F))


def box(x0, x1, y0, y1, z0, z1):
    V = np.array([[x, y, z] for z in (z0, z1) for y in (y0, y1) for x in (x0, x1)], float)
    F = np.array([[0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6], [0, 1, 5], [0, 5, 4],
                  [2, 6, 7], [2, 7, 3], [0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5]])
    return orient_closed(V, F)


# ───────────────────────────── pièces de la sculpture ─────────────────────────────
def build_bag():
    s = np.linspace(BAG_S0, BAG_S1, 170)
    th = np.linspace(0, 2 * np.pi, 112, endpoint=False)
    P = bag_xyz(s[:, None], th[None, :])
    return tube_from_grid(P, cap0=P[0].mean(0), cap1=P[-1].mean(0))


def build_nozzle():
    s = np.linspace(0.0, NOZ_L, 56)
    th = np.linspace(0, 2 * np.pi, 144, endpoint=False)
    P = nozzle_xyz(s[:, None], th[None, :])
    tip_center = TIP + 0.04 * D                # creux de la douille, côté pointe
    tip_center[1] = P[0].mean(0)[1]
    return tube_from_grid(P, cap0=tip_center, cap1=P[-1].mean(0))


# Coulure de crème : (x, y, z, largeur, épaisseur, phi) ; phi = 0 contre le mur, 90° à plat sur l'assise
ICING = [
    (0.000, 0.100, 1.040, 0.080, 0.060, 0),
    (-0.020, 0.085, 0.960, 0.100, 0.055, 0),
    (-0.055, 0.065, 0.820, 0.120, 0.055, 0),
    (-0.085, 0.060, 0.680, 0.130, 0.060, 0),
    (-0.090, 0.068, 0.540, 0.140, 0.070, 25),
    (-0.060, 0.100, 0.490, 0.190, 0.060, 90),
    (0.020, 0.130, 0.478, 0.240, 0.050, 90),
    (0.120, 0.175, 0.474, 0.260, 0.045, 90),
    (0.230, 0.215, 0.472, 0.210, 0.042, 90),
    (0.320, 0.290, 0.470, 0.140, 0.040, 90),
    (0.350, 0.380, 0.466, 0.100, 0.042, 70),
    (0.358, 0.452, 0.420, 0.085, 0.048, 20),
    (0.360, 0.474, 0.330, 0.070, 0.050, 0),
    (0.360, 0.478, 0.230, 0.060, 0.050, 0),
    (0.360, 0.478, 0.185, 0.015, 0.015, 0),
]


def build_icing(n=150, nt=20):
    c = np.array(ICING, float)
    pts = c[:, :3]
    chord = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    t = np.linspace(0, chord[-1], n)
    sp = lambda col: PchipInterpolator(chord, col)(t)
    C = np.stack([sp(pts[:, k]) for k in range(3)], 1)
    w, h, phi = sp(c[:, 3]), sp(c[:, 4]), np.radians(sp(c[:, 5]))
    T = np.gradient(C, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    nref = np.stack([np.zeros(n), np.cos(phi), np.sin(phi)], 1)
    W = np.cross(nref, T)
    W /= np.linalg.norm(W, axis=1, keepdims=True)
    N = np.cross(T, W)
    th = np.linspace(0, 2 * np.pi, nt, endpoint=False)
    P = (C[:, None, :]
         + (w / 2)[:, None, None] * np.cos(th)[None, :, None] * W[:, None, :]
         + (h / 2)[:, None, None] * np.sin(th)[None, :, None] * N[:, None, :])
    return tube_from_grid(P, cap0=C[0], cap1=C[-1])


# Cupcakes imprimés sur la poche : (s centre, décalage latéral u en m, échelle, papier)
CUPCAKES = [
    (1.50, +0.09, 1.00, "papier"),
    (1.31, -0.23, 0.95, "chocolat"),
    (0.96, +0.21, 1.10, "papier"),
    (1.12, +0.40, 0.85, "papier"),
    (1.63, -0.30, 0.70, "papier"),
    (1.01, -0.36, 0.90, "chocolat"),
]


def _cupcake_layers(k):
    sc = lambda g: shapely.affinity.scale(g, 1.2 * k, 1.2 * k, origin=(0, 0))
    wrapper = Polygon([(-0.065, -0.095), (0.065, -0.095), (0.095, -0.020), (-0.095, -0.020)])
    cream = unary_union([Point(-0.05, 0.005).buffer(0.05), Point(0.05, 0.005).buffer(0.05),
                         Point(0, 0.045).buffer(0.055), Point(0, 0.075).buffer(0.032),
                         Polygon([(-0.085, -0.025), (0.085, -0.025), (0.085, 0.01), (-0.085, 0.01)])])
    cherry = Point(0.005, 0.105).buffer(0.020)
    face = unary_union([Point(-0.028, -0.045).buffer(0.0075), Point(0.028, -0.045).buffer(0.0075),
                        Point(0, -0.065).buffer(0.0065)])
    # (nom de couche, géométrie, hauteur au-dessus de la poche)
    return [("paper", sc(wrapper), 0.004), ("creme", sc(cream), 0.008),
            ("cerise", sc(cherry), 0.012), ("visage", sc(face), 0.007)]


def _decal_solid(poly, sc, th0, height, depth=0.003):
    """Découpe `poly` (repère local a,b) et la plaque sur la poche en solide mince."""
    parts = [poly] if poly.geom_type == "Polygon" else list(poly.geoms)
    shells = []
    for g in parts:
        g = orient(g, 1.0)
        L = g.exterior.length
        nb = max(12, int(L / 0.010))
        ring = np.array([g.exterior.interpolate(i * L / nb).coords[0] for i in range(nb)])
        inner = g.buffer(-0.006)
        pts = [ring]
        if not inner.is_empty:
            minx, miny, maxx, maxy = inner.bounds
            gx, gy = np.meshgrid(np.arange(minx, maxx + 1e-9, 0.011), np.arange(miny, maxy + 1e-9, 0.011))
            gx, gy = gx.ravel(), gy.ravel()
            m = shapely.contains_xy(inner, gx, gy)
            pts.append(np.stack([gx[m], gy[m]], 1))
        pts = np.vstack(pts)
        tri = Delaunay(pts).simplices
        cen = pts[tri].mean(1)
        tri = tri[shapely.contains_xy(g, cen[:, 0], cen[:, 1])]
        a, b = pts[:, 0], pts[:, 1]
        S = sc + b
        TH = th0 - a / R_BAG(S)
        top = bag_xyz(S, TH)
        nrm = bag_normal(S, TH)
        top_v = top + nrm * height
        bot_v = top - nrm * depth
        n = len(pts)
        V = np.vstack([top_v, bot_v])
        F = [tri, tri[:, ::-1] + n]
        i = np.arange(nb)
        j = (i + 1) % nb
        F.append(np.stack([i, i + n, j + n], 1))
        F.append(np.stack([i, j + n, j], 1))
        shells.append(orient_closed(V, np.vstack(F)))
    return shells


def build_cupcakes():
    out = {"papier": [], "chocolat": [], "creme": [], "cerise": [], "visage": []}
    for sc, u0, k, paper in CUPCAKES:
        th0 = math.acos(np.clip(u0 / float(R_BAG(sc)), -0.97, 0.97))
        for name, geom, h in _cupcake_layers(k):
            key = paper if name == "paper" else name
            out[key] += _decal_solid(geom, sc, th0, h)
    return {k: merge(v) for k, v in out.items() if v}


def build_bench():
    wood, steel = [], []
    x0, x1 = BENCH_X
    ys = 0.03
    for i in range(7):                                   # lames de l'assise
        y0 = ys + i * (0.048 + 0.008)
        wood.append(box(x0, x1, y0, y0 + 0.048, SEAT_TOP - 0.04, SEAT_TOP))
    ztop = SEAT_TOP - 0.04
    for xa in (x0 + 0.03, x1 - 0.07):                    # deux cadres d'extrémité
        xb = xa + 0.04
        steel.append(box(xa, xb, 0.04, 0.40, 0.0, 0.04))             # pied
        steel.append(box(xa, xb, 0.04, 0.08, 0.04, ztop - 0.04))     # jambe arrière
        steel.append(box(xa, xb, 0.36, 0.40, 0.04, ztop - 0.04))     # jambe avant
        steel.append(box(xa, xb, 0.04, 0.40, ztop - 0.04, ztop))     # traverse haute
    for ya in (0.04, 0.36):                              # longerons
        steel.append(box(x0 + 0.07, x1 - 0.07, ya, ya + 0.04, ztop - 0.04, ztop))
    return merge(wood), merge(steel)


def to_public_side(mesh):
    """Construit côté +Y puis symétrise par rapport au plan du mur : le public est côté -Y."""
    V, F = mesh
    V = V * np.array([1.0, -1.0, 1.0])
    return V, F[:, ::-1].copy()


def build_all():
    raw = {"bag": build_bag(), "nozzle": build_nozzle(), "icing": build_icing(),
           "wood": None, "steel": None}
    raw["wood"], raw["steel"] = build_bench()
    cup = build_cupcakes()
    for name, (V, F) in raw.items():
        assert signed_volume(V, F) > 0, name
    out = {k: to_public_side(v) for k, v in raw.items()}
    out["cup"] = {k: to_public_side(v) for k, v in cup.items()}
    for name, m in out.items():
        for V2, F2 in (m.values() if isinstance(m, dict) else [m]):
            assert signed_volume(V2, F2) > 0, name
    return out


# ───────────────────────────────── export IFC ─────────────────────────────────
def write_ifc(meshes, out_path):
    import ifcopenshell
    import ifcopenshell.api.context as api_ctx
    import ifcopenshell.api.geometry as api_geo
    import ifcopenshell.api.material as api_mat
    import ifcopenshell.api.project as api_prj
    import ifcopenshell.api.pset as api_pset
    import ifcopenshell.api.root as api_root
    import ifcopenshell.api.spatial as api_spa
    import ifcopenshell.api.aggregate as api_agg
    import ifcopenshell.api.style as api_sty
    import ifcopenshell.api.unit as api_unit

    f = ifcopenshell.file(schema="IFC4")
    proj = api_root.create_entity(f, ifc_class="IfcProject", name="Poche à douille géante")
    api_unit.assign_unit(f, units=[
        api_unit.add_si_unit(f, unit_type="LENGTHUNIT"),
        api_unit.add_si_unit(f, unit_type="AREAUNIT"),
        api_unit.add_si_unit(f, unit_type="VOLUMEUNIT"),
    ])
    model_ctx = api_ctx.add_context(f, context_type="Model")
    body = api_ctx.add_context(f, context_type="Model", context_identifier="Body",
                               target_view="MODEL_VIEW", parent=model_ctx)
    site = api_root.create_entity(f, ifc_class="IfcSite", name="Site")
    bldg = api_root.create_entity(f, ifc_class="IfcBuilding", name="Façade")
    storey = api_root.create_entity(f, ifc_class="IfcBuildingStorey", name="Niveau 0")
    api_agg.assign_object(f, products=[site], relating_object=proj)
    api_agg.assign_object(f, products=[bldg], relating_object=site)
    api_agg.assign_object(f, products=[storey], relating_object=bldg)

    styles, mats = {}, {}

    def style(key, label, transp=0.0, metal=False):
        if key not in styles:
            st = api_sty.add_style(f, name=label)
            r, g, b = COL[key]
            api_sty.add_surface_style(f, style=st, ifc_class="IfcSurfaceStyleRendering", attributes={
                "SurfaceColour": {"Name": None, "Red": r, "Green": g, "Blue": b},
                "Transparency": transp,
                "ReflectanceMethod": "METAL" if metal else "PLASTIC",
            })
            styles[key] = st
            mats[key] = api_mat.add_material(f, name=label, category="metal" if metal else "plastic")
            api_sty.assign_material_style(f, material=mats[key], style=st, context=body)
        return styles[key], mats[key]

    def add_part(cls, name, items, ensemble, note, predefined=None):
        """items : liste de (V, F, clé_couleur, libellé_matériau, métal)."""
        el = api_root.create_entity(f, ifc_class=cls, name=name, predefined_type=predefined)
        fsets = []
        for V, F, key, label, metal in items:
            st, _ = style(key, label, metal=metal)
            pl = f.createIfcCartesianPointList3D([tuple(round(float(c), 5) for c in v) for v in V])
            fs = f.createIfcTriangulatedFaceSet(pl, None, True, [tuple(int(i) + 1 for i in t) for t in F], None)
            api_sty.assign_item_style(f, item=fs, style=st)
            fsets.append(fs)
        rep = f.createIfcShapeRepresentation(body, "Body", "Tessellation", fsets)
        api_geo.assign_representation(f, product=el, representation=rep)
        api_geo.edit_object_placement(f, product=el)
        api_spa.assign_container(f, products=[el], relating_structure=storey)
        api_mat.assign_material(f, products=[el], material=style(items[0][2], items[0][3], metal=items[0][4])[1])
        ps = api_pset.add_pset(f, product=el, name="Arkyl_Sculpture")
        api_pset.edit_pset(f, pset=ps, properties={"Ensemble": ensemble, "Remarque": note})
        return el

    ENS = "Poche à douille géante"
    SRC = "Géométrie estimée d'après photo - dimensions à vérifier sur site"
    bag, noz, ice, cup = meshes["bag"], meshes["nozzle"], meshes["icing"], meshes["cup"]
    add_part("IfcBuildingElementProxy", "Sculpture - Poche (tissu)",
             [(*bag, "tissu", "Toile PVC jaune pâle", False)], ENS, SRC)
    add_part("IfcBuildingElementProxy", "Sculpture - Douille (inox)",
             [(*noz, "inox", "Inox poli", True)], ENS, SRC)
    add_part("IfcBuildingElementProxy", "Sculpture - Coulure de crème",
             [(*ice, "creme_glacage", "Résine crème jaune", False)], ENS, SRC)
    labels = {"papier": ("Impression - caramel", "papier"), "chocolat": ("Impression - chocolat", "chocolat"),
              "creme": ("Impression - crème", "creme"), "cerise": ("Impression - cerise", "cerise"),
              "visage": ("Impression - visage", "visage")}
    for k, (lbl, ck) in labels.items():
        if k in cup:
            add_part("IfcBuildingElementProxy", f"Sculpture - Cupcake ({k})",
                     [(*cup[k], ck, lbl, False)], ENS, "Motif en relief mince (3-12 mm) plaqué sur la poche")
    wood, steel = meshes["wood"], meshes["steel"]
    add_part("IfcFurniture", "Banc bois et acier",
             [(*wood, "bois", "Bois - lames d'assise", False), (*steel, "acier", "Acier peint gris", False)],
             "Banc", "Banc 1,60 m, assise à 0,45 m (estimé)", predefined="USERDEFINED")

    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    f.write(str(out_path))
    return out_path


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else str(Path(__file__).with_name("poche-a-douille-geante.ifc"))
    m = build_all()
    for k, v in m.items():
        if isinstance(v, dict):
            for kk, (V, F) in v.items():
                print(f"{k}.{kk}: {len(V)} sommets, {len(F)} triangles")
        else:
            print(f"{k}: {len(v[0])} sommets, {len(v[1])} triangles")
    print("écrit :", write_ifc(m, out))
