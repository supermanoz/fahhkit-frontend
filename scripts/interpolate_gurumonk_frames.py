#!/usr/bin/env python3
"""Motion-compensated in-between frames for the Guru Monk sheets.

The monk sheets have only 22-24 frames (the shop heroes have ~235 at 24fps),
and consecutive monk fly frames differ ~3x more than a hero's, so playing the
originals either runs in one second or snaps from pose to pose. This inserts
SUBDIV-1 in-between frames per pair so the sequence can play at 24fps like the
heroes' emotes, just at the monk's own pace.

  python3 -m venv .venv && .venv/bin/pip install opencv-python-headless numpy
  .venv/bin/python scripts/interpolate_gurumonk_frames.py

Reads  assets-src/gurumonk/gurumonk_{idle,idle2,fly}.png (originals).
Writes assets-src/gurumonk/x4/gurumonk_<name>_x4.png (+ .json): a grid sheet of
the extended sequence, which scripts/build_gurumonk_sheets.mjs turns into the
bundled WebP + manifest.

Method: dense optical flow (Farneback) A->B on the premultiplied RGBA frames
composited on grey, then for each t in (0,1): sample A at q - t*F and B at
q + (1-t)*F (premultiplied, bilinear) and blend (1-t)*A + t*B.
"""
import json
import math
import os
import sys

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "assets-src", "gurumonk")
OUT = os.path.join(SRC, "x4")
SUBDIV = 4
# per sequence: source pair indices (i -> i+1) that need the one-sided warp
BIG_PAIRS = {"fly": {19, 21}}
COLS = 12

os.makedirs(OUT, exist_ok=True)


def load_rgba(name):
    img = cv2.imread(os.path.join(SRC, name), cv2.IMREAD_UNCHANGED)
    img = cv2.cvtColor(img, cv2.COLOR_BGRA2RGBA)
    img[img[..., 3] <= 8] = 0  # invisible haze
    return img


def even_cells(img, cols, rows, n):
    h, w = img.shape[:2]
    cw, ch = w // cols, h // rows
    return [
        img[(i // cols) * ch : (i // cols + 1) * ch, (i % cols) * cw : (i % cols + 1) * cw]
        for i in range(n)
    ]


def idle2_cells(img, n=22):
    # real pitch ~192.4px (see build_gurumonk_sheets.mjs history); 192px cells
    CW, CH, PITCH, X0, COLS_ = 192, 362, 192.4, 10.7, 11
    out = []
    for i in range(n):
        r = i // COLS_
        sx = int(round(X0 + PITCH * (i % COLS_)))
        cell = np.zeros((CH, CW, 4), np.uint8)
        src = img[r * CH : (r + 1) * CH, max(0, sx) : sx + CW]
        cell[:, : src.shape[1]] = src
        out.append(cell)
    return out


def premul(f):
    a = f[..., 3:4].astype(np.float32) / 255.0
    return np.concatenate([f[..., :3].astype(np.float32) * a, a * 255.0], axis=2)


def gray_on_grey(f):
    a = f[..., 3:4].astype(np.float32) / 255.0
    rgb = f[..., :3].astype(np.float32) * a + 128.0 * (1 - a)
    return cv2.cvtColor(rgb.astype(np.uint8), cv2.COLOR_RGB2GRAY)


def inbetweens(a, b, n, big=False):
    h, w = a.shape[:2]
    ga, gb = gray_on_grey(a), gray_on_grey(b)
    # big pose jumps (seated -> hover) need a wide window / more pyramid levels
    flow = cv2.calcOpticalFlowFarneback(ga, gb, None, 0.5, 6, 51, 7, 7, 1.5, 0)
    # forward/backward consistency: average with the negated reverse flow
    back = cv2.calcOpticalFlowFarneback(gb, ga, None, 0.5, 6, 51, 7, 7, 1.5, 0)
    flow = 0.5 * (flow - back)
    pa, pb = premul(a), premul(b)
    # Pose jumps that flow cannot follow (found by eye: hover -> landing,
    # seated -> standing) would double-expose the body in a 50/50 blend, so for
    # those pairs each in-between is warped from ONE side and the cross-fade is
    # switched A -> B at the midpoint (no ghost frames).
    gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    res = []
    for k in range(1, n):
        t = k / n
        wa = cv2.remap(pa, gx - t * flow[..., 0], gy - t * flow[..., 1],
                       cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
        wb = cv2.remap(pb, gx + (1 - t) * flow[..., 0], gy + (1 - t) * flow[..., 1],
                       cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
        mix = (1.0 if t >= 0.5 else 0.0) if big else t
        m = (1 - mix) * wa + mix * wb
        alpha = np.clip(m[..., 3:4], 0, 255)
        rgb = np.where(alpha > 0.5, m[..., :3] / np.maximum(alpha / 255.0, 1e-3), 0)
        res.append(np.concatenate([np.clip(rgb, 0, 255), alpha], axis=2).astype(np.uint8))
    return res


def extend(frames, loop, big_pairs=()):
    out = []
    pairs = len(frames) if loop else len(frames) - 1
    for i in range(pairs):
        out.append(frames[i])
        out.extend(inbetweens(frames[i], frames[(i + 1) % len(frames)], SUBDIV, i in big_pairs))
    if not loop:
        out.append(frames[-1])
    return out


def write_sheet(frames, name, orig_count):
    ch, cw = frames[0].shape[:2]
    rows = math.ceil(len(frames) / COLS)
    sheet = np.zeros((rows * ch, COLS * cw, 4), np.uint8)
    for i, f in enumerate(frames):
        sheet[(i // COLS) * ch : (i // COLS + 1) * ch, (i % COLS) * cw : (i % COLS + 1) * cw] = f
    cv2.imwrite(os.path.join(OUT, f"gurumonk_{name}_x{SUBDIV}.png"),
                cv2.cvtColor(sheet, cv2.COLOR_RGBA2BGRA))
    meta = {"frameWidth": cw, "frameHeight": ch, "cols": COLS, "rows": rows,
            "frames": len(frames), "subdiv": SUBDIV, "sourceFrames": orig_count}
    with open(os.path.join(OUT, f"gurumonk_{name}_x{SUBDIV}.json"), "w") as fh:
        json.dump(meta, fh, indent=2)
    print(name, meta)


for name, loop, getter in [
    ("fly", False, lambda: even_cells(load_rgba("gurumonk_fly.png"), 12, 2, 24)),
    ("idle", True, lambda: even_cells(load_rgba("gurumonk_idle.png"), 12, 2, 24)),
    ("idle2", True, lambda: idle2_cells(load_rgba("gurumonk_idle2.png"))),
]:
    src = getter()
    write_sheet(extend(src, loop, BIG_PAIRS.get(name, ())), name, len(src))
