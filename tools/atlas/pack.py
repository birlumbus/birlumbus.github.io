"""Pack one or more simulation directories for the static browser demo.

Run using ocean-surface-repair/run.zsh from the recovered Python environment.
Pass the world directory's parent, followed by an optional terrain subdirectory.
"""
import argparse
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

OUT = Path(__file__).resolve().parents[2] / 'public/world-generator/atlas'


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def plate_mask(xyz, ids):
    plates, labels = np.unique(ids, return_inverse=True)
    if not 1 < len(plates) < 256:
        raise ValueError('Unexpected plate count')
    tree = cKDTree(xyz)
    lon = ((np.arange(2048) + .5) / 1024 - 1) * np.pi
    bands = []
    for i in range(0, 1024, 64):
        lat = (.5 - (np.arange(i, i + 64)[:, None] + .5) / 1024) * np.pi
        v = np.stack(np.broadcast_arrays(np.cos(lat) * np.cos(lon),
                                         np.cos(lat) * np.sin(lon), np.sin(lat)), axis=-1)
        bands.append(labels[tree.query(v)[1]])
    p = np.vstack(bands).astype('u1')
    # Smooth only the display mask, with wraparound at the date line.
    strength = np.zeros_like(p, dtype=np.float32)
    clean = p.copy()
    for label in range(len(plates)):
        weight = gaussian_filter((p == label).astype(np.float32), 4.2, mode=('nearest', 'wrap'))
        clean[weight > strength] = label
        np.maximum(strength, weight, out=strength)
    if np.mean(clean != p) >= .05 or len(np.unique(clean)) != len(plates):
        raise ValueError('Mask smoothing changed too much of the plate field')
    return clean, plates.tolist()


def pack(root, stage, out):
    world = root / 'world'
    metadata = json.loads((world / 'world.json').read_text())
    seed = metadata['config']['seed']
    if not metadata['complete'] or metadata['time_myr'] != 180:
        raise ValueError('Expected a completed 180 My world')
    for filename in ['fields.npz', 'mesh.npz']:
        if sha(world / filename) != metadata['checksums'][filename]:
            raise ValueError('Changed physical input ' + filename)
    evidence = json.loads((root / stage / 'INPUTS.json').read_text())
    if (evidence['seed'] != seed or evidence['kind'] != 'fresh' or
            evidence['inputs']['physical']['manifest']['sha256'] != sha(world / 'world.json')):
        raise ValueError('Physical checkpoint and terrain disagree')
    raster = root / stage / 'RASTER.npz'
    h = np.load(raster)['encoded']
    if h.shape != (1024, 2048) or not np.isfinite(h).all():
        raise ValueError('Unexpected elevation grid')
    xyz = np.load(world / 'mesh.npz')['directions']
    fields = np.load(world / 'fields.npz')
    ids = fields['plate_id']
    # Ensure we have the correct axis convention before overlaying plates.
    rows = np.clip(((.5 - np.arcsin(xyz[:, 2]) / np.pi) * 1024).astype(int), 0, 1023)
    cols = ((1 + np.arctan2(xyz[:, 1], xyz[:, 0]) / np.pi) * 1024).astype(int) % 2048
    match = np.corrcoef(h[rows, cols], fields['elevation_km'])[0, 1]
    if not match > .55:
        raise ValueError('Terrain and physical elevation patterns are misaligned')
    p, plates = plate_mask(xyz, ids)
    z = np.floor(h / 4).astype('<i2')
    raw = np.diff(z, axis=1, prepend=np.zeros((1024, 1), dtype='<i2')).tobytes() + p.tobytes()
    data = gzip.compress(raw, 6, mtime=0)
    if gzip.decompress(data) != raw:
        raise ValueError('Round trip failed')
    destination = out / f'{seed}.bin'
    destination.write_bytes(data)
    return dict(seed=seed, age_myr=metadata['time_myr'], plate_ids_in_display_order=plates,
                height_correlation=round(float(match), 4), bytes=len(data),
                snapshot_sha256=sha(destination), raster_sha256=sha(raster),
                physical_sha256=sha(world / 'world.json'), recipe_sha256=evidence['recipe']['sha256'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('roots', type=Path, nargs='+')
    parser.add_argument('--stage', default='surface-repair')
    parser.add_argument('--out', type=Path, default=OUT)
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    for path in args.roots:
        print(json.dumps(pack(path, args.stage, args.out)), flush=True)
