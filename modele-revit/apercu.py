#!/usr/bin/env python3
"""Rendu de contrôle (z-buffer) relu directement depuis le fichier IFC.
Usage : python3 apercu.py poche-a-douille-geante.ifc apercu.png
Dépendances : numpy, matplotlib (pour l'écriture PNG), ifcopenshell
"""
import sys
import numpy as np
import ifcopenshell
import ifcopenshell.geom as geom
import matplotlib.image as mpimg


def load(path):
    f = ifcopenshell.open(path)
    s = geom.settings()
    tris, cols = [], []
    for el in f.by_type("IfcProduct"):
        if not el.Representation:
            continue
        g = geom.create_shape(s, el).geometry
        v = np.array(g.verts).reshape(-1, 3)
        fa = np.array(g.faces).reshape(-1, 3)
        mats = g.materials
        ids = np.array(g.material_ids)
        c = np.array([[m.get_color().r(), m.get_color().g(), m.get_color().b()] for m in mats])
        tris.append(v[fa])
        cols.append(c[ids])
    return np.concatenate(tris), np.concatenate(cols)


def quad(p0, p1, p2, p3):
    return np.array([[p0, p1, p2], [p0, p2, p3]], float)


def render(tris, cols, eye, target, fov=38, size=(900, 1100), ss=2, bg=(0.93, 0.93, 0.92)):
    W, H = size[0] * ss, size[1] * ss
    eye, target = np.array(eye, float), np.array(target, float)
    fwd = target - eye
    fwd /= np.linalg.norm(fwd)
    right = np.cross(fwd, [0, 0, 1])
    right /= np.linalg.norm(right)
    up = np.cross(right, fwd)
    f = 0.5 * H / np.tan(np.radians(fov) / 2)
    rel = tris - eye
    cam = np.stack([rel @ right, rel @ up, rel @ fwd], -1)             # (n,3,3)
    ok = (cam[..., 2] > 0.05).all(1)
    cam = cam[ok]
    tcols = cols[ok]
    tw = tris[ok]
    n = np.cross(tw[:, 1] - tw[:, 0], tw[:, 2] - tw[:, 0])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    # éclairage : lumière en haut à gauche de la caméra + ambiante
    L = -fwd * 0.6 + up * 0.55 - right * 0.45
    L /= np.linalg.norm(L)
    cen = tw.mean(1)
    to_eye = eye - cen
    flip = (n * to_eye).sum(1) < 0
    n[flip] *= -1                                                       # double face
    lam = np.clip((n * L).sum(1), 0, 1)
    shade = 0.42 + 0.58 * lam
    sx = cam[..., 0] / cam[..., 2] * f + W / 2
    sy = H / 2 - cam[..., 1] / cam[..., 2] * f
    zb = np.full((H, W), np.inf)
    img = np.empty((H, W, 3))
    img[:] = bg
    order = np.argsort(-cam[..., 2].mean(1))                            # peu importe avec z-buffer
    for k in order:
        x, y, z = sx[k], sy[k], cam[k, :, 2]
        x0, x1 = int(max(np.floor(x.min()), 0)), int(min(np.ceil(x.max()), W - 1))
        y0, y1 = int(max(np.floor(y.min()), 0)), int(min(np.ceil(y.max()), H - 1))
        if x1 < x0 or y1 < y0:
            continue
        den = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2])
        if abs(den) < 1e-12:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        a = ((y[1] - y[2]) * (gx - x[2]) + (x[2] - x[1]) * (gy - y[2])) / den
        b = ((y[2] - y[0]) * (gx - x[2]) + (x[0] - x[2]) * (gy - y[2])) / den
        c = 1 - a - b
        m = (a >= 0) & (b >= 0) & (c >= 0)
        if not m.any():
            continue
        zz = 1.0 / (a / z[0] + b / z[1] + c / z[2])
        sub = zb[y0:y1 + 1, x0:x1 + 1]
        upd = m & (zz < sub)
        sub[upd] = zz[upd]
        img[y0:y1 + 1, x0:x1 + 1][upd] = np.clip(tcols[k] * shade[k], 0, 1)
    # réduction supersampling
    img = img.reshape(size[1], ss, size[0], ss, 3).mean((1, 3))
    return img


def main(ifc, out):
    tris, cols = load(ifc)
    # décor de référence (non exporté) : mur et sol
    wall = quad((-3, 0, 0), (4, 0, 0), (4, 0, 4.2), (-3, 0, 4.2))
    floor = quad((-3, 0, 0), (4, 0, 0), (4, -3.5, 0), (-3, -3.5, 0))
    tris_all = np.concatenate([tris, wall, floor])
    cols_all = np.concatenate([cols, np.tile([[0.96, 0.96, 0.95]], (2, 1)), np.tile([[0.78, 0.78, 0.77]], (2, 1))])
    views = [
        ("face (comme la photo)", dict(eye=(-1.1, -4.2, 1.5), target=(0.35, -0.1, 1.55), fov=48)),
        ("profil droit", dict(eye=(5.0, -1.2, 1.7), target=(0.2, -0.2, 1.6), fov=40)),
    ]
    imgs = [render(tris_all, cols_all, **v, size=(700, 1000)) for _, v in views]
    mpimg.imsave(out, np.concatenate(imgs, axis=1))
    print("écrit", out)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
