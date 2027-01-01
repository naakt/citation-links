#!/usr/bin/env python3
"""Fail closed on unexpected public-tree contents and validate both site editions."""
from datetime import datetime
import json
from pathlib import Path
import shutil
import math
import re
from dataset import validate_site, require, ROOT, valid_doi
from public_text import public_text

MIN_ROOMS = 5
MIN_ATTEMPTS = 10
MAX_RECORDS = 100
MAX_STATS_BYTES = 256 * 1024
MAX_COUNT = 1_000_000_000
DEFINITIONS = {
    'popular': 'Most frequently selected target papers across started races',
    'hardest': 'Lowest completion rate across participants in completed races; a minimum of 5 completed rooms and 10 participant attempts',
    'leaderboard': 'Registered players who explicitly opted into public rankings; real-paper races only',
}
FIELDS = {
    'leaderboard': {'player','finishes','wins','bestMs'},
    'popularTargets': {'title','year','doi','races'},
    'hardestTargets': {'title','year','doi','races','attempts','finishes','completionRate','avgFinishHops'},
}

def count(value, minimum=0, maximum=MAX_COUNT):
    return type(value) is int and minimum <= value <= maximum

def number(value, minimum, maximum):
    return type(value) in (int,float) and minimum <= value <= maximum and math.isfinite(value)

def valid_timestamp(value):
    if not isinstance(value,str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z',value):
        return False
    try:
        return 2000 <= datetime.fromisoformat(value.replace('Z','+00:00')).year <= 2100
    except ValueError:
        return False

def validate_stats(d):
    """Check public claims and shapes; cannot prove private room uniqueness/consent."""
    require(isinstance(d,dict) and set(d)=={'schemaVersion','generatedAt','minimumRooms','definition',*FIELDS},'Bad stats schema')
    require(type(d['schemaVersion']) is int and d['schemaVersion']==1,'Bad stats version')
    require(valid_timestamp(d['generatedAt']),'Invalid stats timestamp')
    require(type(d['minimumRooms']) is int and d['minimumRooms']==MIN_ROOMS,'Invalid public threshold')
    require(d['definition']==DEFINITIONS,'Unexpected stats definitions')
    for collection,fields in FIELDS.items():
        records=d[collection]
        require(isinstance(records,list) and len(records)<=MAX_RECORDS,'Invalid stats collection')
        for item in records:
            require(isinstance(item,dict) and set(item)==fields,'Unexpected stats field')
            if collection=='leaderboard':
                require(public_text(item['player'],1,40),'Invalid public display pseudonym')
                require(count(item['finishes'],1) and count(item['wins'],0,item['finishes']) and count(item['bestMs'],1,86_400_000),'Invalid ranking values')
            else:
                require(public_text(item['title'],1,400),'Invalid target title')
                require(item['year'] is None or count(item['year'],1000,2100),'Invalid target year')
                doi=item['doi']
                require(doi is None or (public_text(doi,1,240) and valid_doi(doi)),'Invalid target DOI')
                require(count(item['races'],MIN_ROOMS),'Insufficient qualifying rooms')
                if collection=='hardestTargets':
                    require(count(item['attempts'],max(MIN_ATTEMPTS,item['races'])) and count(item['finishes'],0,item['attempts']),'Invalid attempts or finishes')
                    require(number(item['completionRate'],0,100) and abs(item['completionRate']-100*item['finishes']/item['attempts'])<=0.500000001,'Invalid completion rate')
                    hops=item['avgFinishHops']
                    require((hops is None if item['finishes']==0 else number(hops,1,MAX_COUNT)),'Invalid average finishing hops')
    return d

def publication_gate(d):
    validate_stats(d)
    # Public claims alone cannot establish consent or distinct qualifying rooms.
    # A separately reviewed private exporter and release procedure must precede
    # a code-reviewed change to this gate, never a flag in the data itself.
    require(not any(d[key] for key in FIELDS),'Nonempty public statistics remain disabled pending private publication review')

def no_duplicate_keys(pairs):
    result={}
    for key,value in pairs:
        require(key not in result,'Duplicate JSON key')
        result[key]=value
    return result

def reject_constant(_):
    raise ValueError('Non-finite JSON number')

def validate(root=ROOT/'public-dashboard', *, generated_walkthrough=False):
    # Check symlinks before reading any public artifact.
    require(not root.is_symlink(),'Symlinks forbidden in public tree')
    actual=set()
    for p in root.rglob('*'):
        require(not p.is_symlink(),'Symlinks forbidden in public tree')
        if p.is_file(): actual.add(p.relative_to(root).as_posix())
    manifest=validate_site(root/'play')
    expected={'index.html','style.css','dashboard.js','data/stats.json','walkthrough.html',
              'play/index.html','play/online.html','play/online-guide.html','play/catalogue.html','play/explore.html','play/explore.css','play/explore.mjs','play/explore-core.mjs','play/explore-zoom.mjs','play/paper.html','play/paper.mjs','play/between.html','play/between.mjs','play/style.css','play/app.mjs','play/citation-views.mjs','play/core.mjs','play/route-graph.mjs','play/bibliography.mjs','play/progression.mjs','play/race-evidence.mjs','play/evidence-store.mjs','play/achievements.mjs','play/ghost.mjs','play/visual-ghost.mjs','play/local-state.mjs','play/manifest.json'}
    expected|={'play/'+x['file'] for x in manifest['datasets']}
    if generated_walkthrough:
        from walkthrough_media import MEDIA_NAMES,verify_media
        expected|=MEDIA_NAMES
        verify_media(root,exact=False)
    require(actual==expected, 'Public tree differs from allowlist (paths withheld)')
    stats=root/'data'/'stats.json'
    require(stats.stat().st_size<=MAX_STATS_BYTES,'Stats snapshot too large')
    publication_gate(json.loads(stats.read_text(),object_pairs_hook=no_duplicate_keys,parse_constant=reject_constant))
    print(f'Validated strict public asset tree ({len(actual)} files), dashboard publication gate and Lite graphs')

def stage_pages(output, root=ROOT/'public-dashboard', *, generated_walkthrough=False):
    """Build a fresh Lite-only project site. Never upload the VPS source tree."""
    validate(root, generated_walkthrough=generated_walkthrough)
    output.mkdir(parents=True, exist_ok=False)
    shutil.copytree(root/'play', output/'play')
    assets={'walkthrough.html','style.css'}
    if generated_walkthrough:
        from walkthrough_media import MEDIA_NAMES
        assets.update(MEDIA_NAMES)
    for name in assets:
        shutil.copyfile(root/name, output/name)
    shutil.copyfile(ROOT/'tools/lite/pages-index.html', output/'index.html')
    require({p.name for p in output.iterdir()}==assets|{'play','index.html'},'Unexpected Pages assets')
    print('Staged Lite game and walkthrough without the VPS dashboard')


if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--generated-walkthrough',action='store_true',help='Validate exact CI-generated media in the deployment artifact')
    parser.add_argument('--pages-output',type=Path,help='Build a new Lite-only directory for static hosting')
    args=parser.parse_args()
    if args.pages_output is None:
        validate(generated_walkthrough=args.generated_walkthrough)
    else:
        stage_pages(args.pages_output,generated_walkthrough=args.generated_walkthrough)
