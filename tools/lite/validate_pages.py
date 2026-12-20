#!/usr/bin/env python3
"""Fail closed on unexpected public-tree contents and validate both site editions."""
import json
from pathlib import Path
from dataset import validate_site, require, ROOT
def validate(root=ROOT/'public-dashboard'):
    # No symlinks, archives, logs, database files, arbitrary JSON, or dotfiles.
    manifest=validate_site(root/'play')
    expected={'index.html','style.css','dashboard.js','data/stats.json',
              'play/index.html','play/style.css','play/app.mjs','play/core.mjs','play/route-graph.mjs','play/manifest.json'}
    expected|={'play/'+x['file'] for x in manifest['datasets']}
    actual=set()
    for p in root.rglob('*'):
        require(not p.is_symlink(),'Symlinks forbidden in public tree')
        if p.is_file():actual.add(p.relative_to(root).as_posix())
    require(actual==expected, 'Public tree differs from allowlist: '+str(sorted(actual^expected)))
    d=json.loads((root/'data'/'stats.json').read_text())
    require(set(d)=={'schemaVersion','generatedAt','minimumRooms','definition','leaderboard','popularTargets','hardestTargets'} and d['schemaVersion']==1,'Bad stats schema')
    allowed={
        'leaderboard': {'player','finishes','wins','bestMs'},
        'popularTargets': {'title','year','doi','races'},
        'hardestTargets': {'title','year','doi','races','attempts','finishes','completionRate','avgFinishHops'},
    }
    for collection,fields in allowed.items():
        require(isinstance(d[collection],list),'Invalid stats list')
        for item in d[collection]:require(isinstance(item,dict) and set(item)==fields,'Unexpected stats field')
    require(isinstance(d['definition'],dict) and set(d['definition'])=={'popular','hardest','leaderboard'},'Unexpected stats definitions')
    print(f'Validated strict public asset tree ({len(actual)} files), dashboard fields and Lite graphs')
if __name__=='__main__':validate()
