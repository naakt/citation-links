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

# These directories own source files. Their paths within the static site are
# intentionally independent of their location in the checkout.
LITE_FILES = {
    'play/library-mode/app.mjs',
    'play/library-mode/art-data.mjs',
    'play/library-mode/art-textures.mjs',
    'play/library-mode/catalog.json',
    'play/library-mode/character-art.mjs',
    'play/library-mode/content-manifest.json',
    'play/library-mode/content.mjs',
    'play/library-mode/daylight.mjs',
    'play/library-mode/dust.mjs',
    'play/library-mode/engine.mjs',
    'play/library-mode/glass.mjs',
    'play/library-mode/graphics.mjs',
    'play/library-mode/index.html',
    'play/library-mode/levels.json',
    'play/library-mode/levels.mjs',
    'play/library-mode/menu.css',
    'play/library-mode/renderer.mjs',
    'play/library-mode/static-mesh.mjs',
    'play/library-mode/scene-loader.mjs',
    'play/library-mode/scene-worker.mjs',
    'play/library-mode/scholar-motion.mjs',
    'play/library-mode/scholars.mjs',
    'play/library-mode/shafts.mjs',
    'play/library-mode/style.css',
    'play/challenges.html', 'play/challenges.css', 'play/challenges.mjs', 'play/challenge-sets.mjs',
    'index.html', 'walkthrough.html', 'play/index.html', 'play/online.html',
    'play/online-guide.html', 'play/catalogue.html', 'play/explore.html',
    'play/explore.mjs', 'play/paper.html', 'play/paper.mjs', 'play/between.html',
    'play/between.mjs', 'play/app.mjs', 'play/bibliography.mjs', 'play/race-evidence.mjs', 'play/race-checkpoint.mjs',
    'play/evidence-store.mjs', 'play/ghost.mjs', 'play/visual-ghost.mjs', 'play/local-state.mjs',
}
SHARED_FILES = {
    'style.css', 'play/style.css', 'play/explore.css', 'play/manifest.json',
    'play/citation-views.mjs', 'play/core.mjs', 'play/route-graph.mjs',
    'play/explore-core.mjs', 'play/explore-zoom.mjs', 'play/progression.mjs',
    'play/achievements.mjs', 'play/pace.mjs',
}


def source_files(root):
    require(root.is_dir() and not root.is_symlink(), 'Invalid public source directory')
    files = set()
    for path in root.rglob('*'):
        require(not path.is_symlink(), 'Symlinks forbidden in public tree')
        if not path.is_dir():
            require(path.is_file(), 'Invalid public file type')
            files.add(path.relative_to(root).as_posix())
    return files


def validate(root=ROOT/'lite', *, shared=ROOT/'shared', dashboard=ROOT/'online/dashboard',
             generated_walkthrough=False):
    lite_files = source_files(root)
    shared_files = source_files(shared)
    dashboard_files = source_files(dashboard)
    manifest = validate_site(shared/'play')
    graphs = {'play/' + entry['file'] for entry in manifest['datasets']}
    expected_lite = LITE_FILES.copy()
    if generated_walkthrough:
        from walkthrough_media import MEDIA_NAMES, verify_media
        expected_lite.update(MEDIA_NAMES)
        verify_media(root, exact=False)
    require(lite_files == expected_lite, 'Lite source differs from allowlist')
    require(shared_files == SHARED_FILES | graphs, 'Shared source differs from allowlist')
    require(lite_files.isdisjoint(shared_files), 'Conflicting static destinations')
    require(dashboard_files == {'index.html','dashboard.js','data/stats.json'},
            'Dashboard source differs from allowlist')
    stats = dashboard/'data/stats.json'
    require(stats.stat().st_size <= MAX_STATS_BYTES, 'Stats snapshot too large')
    publication_gate(json.loads(stats.read_text(), object_pairs_hook=no_duplicate_keys,
                                parse_constant=reject_constant))
    print('Validated Lite, shared assets, dashboard publication gate and graphs')


def stage_pages(output, root=ROOT/'lite', *, shared=ROOT/'shared', generated_walkthrough=False):
    """Assemble the public site at its historical, project-relative URLs."""
    validate(root, shared=shared, generated_walkthrough=generated_walkthrough)
    output.mkdir(parents=True, exist_ok=False)
    shutil.copytree(shared, output, dirs_exist_ok=True)
    shutil.copytree(root, output, dirs_exist_ok=True)
    # Node imports these same Lite modules from source. In the public artifact
    # their shared dependencies are siblings served under the original /play/.
    for source in (root/'play').glob('*.mjs'):
        module = source.read_text(encoding='utf-8')
        module = re.sub(r"""(from\s+['"])\.\./\.\./shared/play/""", r"\1./", module)
        require('../../shared/' not in module, 'Unresolved shared module path')
        (output/'play'/source.name).write_text(module, encoding='utf-8')
    print('Staged Pages site')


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
