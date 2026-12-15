"""Measure seven absolute Recipe 22 diagnostics. Relative shelf retention requires a prior build."""
import argparse
import json
import sys
from pathlib import Path
import numpy as np

cli = argparse.ArgumentParser(description=__doc__)
cli.add_argument('surface', type=Path)
cli.add_argument('rasters', nargs='+', type=Path)
args = cli.parse_args()
sys.path.insert(0, str(args.surface / 'comparison/ocean-relief'))
from ocean_profiles import margins, texture
from open_ocean import measure

earth = json.loads((args.surface / 'trials/22/ocean-review.json').read_text())['earth_remote']
for grid in args.rasters:
    if grid.suffix == '.npz':
        z = np.load(grid)['encoded']
    else:
        z = np.fromfile(grid, dtype='<i2').reshape(1024, 2048)
    m, s, remote = margins(z), texture(z), measure(z)
    checks = {
        'narrow_shelf': m['200']['p25'] <= 50,
        'upper_slope': m['1000']['p25'] <= 125,
        'short_to_broad': s['fine_to_broad']['p95'] < 2.35,
        'broad_relief': s['broad_m']['p95'] >= 215,
        'resolved_detail': s['fine_m']['p50'] >= 55,
        'remote_highs': 3 <= remote['shallower_than_3km_pct'] <= 10,
        'median_depth': abs(remote['depth_p50_m'] - earth['depth_p50_m']) <= 350,
    }
    print(json.dumps(dict(name=grid.name, passed=int(sum(checks.values())),
                          misses=[k for k,v in checks.items() if not v],
                          offshore=remote, margins=m, relief=s)), flush=True)
