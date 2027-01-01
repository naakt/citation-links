import copy
import json
import re
import shutil
import tempfile
from pathlib import Path
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import dataset
from validate_pages import stage_pages, validate_stats, publication_gate, DEFINITIONS, no_duplicate_keys, reject_constant, validate

def stats():
    return dict(schemaVersion=1,generatedAt='2026-12-20T00:00:00Z',minimumRooms=5,
                definition=copy.deepcopy(DEFINITIONS),leaderboard=[],popularTargets=[],hardestTargets=[])

def aggregate():
    return dict(title='Synthetic reviewed paper',year=2020,doi='10.1234/abc',races=5,
                attempts=10,finishes=3,completionRate=30,avgFinishHops=4.5)

class PublicationTests(unittest.TestCase):
    def test_lite_only_pages(self):
        with tempfile.TemporaryDirectory() as work:
            output=Path(work)/'site'
            stage_pages(output)
            self.assertEqual({p.name for p in output.iterdir()},
                             {'play','index.html','walkthrough.html','style.css'})
            self.assertIn('url=./play/',(output/'index.html').read_text())
            for page in output.rglob('*.html'):
                for marker in ('Public VPS statistics','dashboard.js','data/stats.json'):
                    self.assertNotIn(marker,page.read_text())
            # Refuse to reuse a directory containing stale dashboard assets.
            (output/'dashboard.js').touch()
            with self.assertRaises(FileExistsError):
                stage_pages(output)

    def test_static_imports_and_online_shared_assets_resolve(self):
        repo = dataset.ROOT
        with tempfile.TemporaryDirectory() as work:
            site = Path(work)/'project-name'
            stage_pages(site)
            for module in (site/'play').glob('*.mjs'):
                imports = re.findall(r"""from\s+['"](\.[^'"]+)['"]""", module.read_text())
                for specifier in imports:
                    target = (module.parent/specifier).resolve()
                    self.assertTrue(target.is_relative_to(site) and target.is_file(),
                                    f'{module.name} imports {specifier}')
            for page in (repo/'online/ui').iterdir():
                assets = re.findall(r"""['"]/play/([^'"]+\.(?:mjs|css))['"]""", page.read_text())
                for name in assets:
                    self.assertEqual((site/'play'/name).read_bytes(),
                                     (repo/'shared/play'/name).read_bytes(), name)

    def test_shared_files_have_one_owner_and_are_allowlisted(self):
        with tempfile.TemporaryDirectory() as work:
            shared = Path(work)/'shared'
            shutil.copytree(dataset.ROOT/'shared', shared)
            for name in ('app.mjs', 'server.mjs'):
                extra = shared/'play'/name
                extra.write_text('export const unexpected = true;')
                with self.subTest(name=name), self.assertRaises(ValueError):
                    validate(shared=shared)
                extra.unlink()

    def test_existing_tree(self):
        validate()

    def test_ranked_reference_cannot_enter_lite_artifact(self):
        repo=Path(__file__).resolve().parents[3]
        public=repo/'lite'
        reference=repo/'tools/lite/ranked-reference/verifier.mjs'
        self.assertTrue(reference.is_file())
        for module in (public/'play').glob('*.mjs'):
            self.assertNotIn('ranked-reference',module.read_text(encoding='utf-8'))
        with tempfile.TemporaryDirectory() as work:
            copied=Path(work)/'lite'
            shutil.copytree(public,copied)
            shutil.copy2(reference,copied/'play'/'verifier.mjs')
            with self.assertRaises(ValueError):
                validate(copied)

    def test_aggregate_shape_not_publication_authority(self):
        data=stats()
        data['hardestTargets']=[aggregate()]
        data['popularTargets']=[dict(title='Another paper',year=None,doi=None,races=5)]
        validate_stats(data)
        with self.assertRaises(ValueError): publication_gate(data)
        publication_gate(stats())

    def test_invalid_aggregates(self):
        cases=[('races',4),('races',True),('attempts',9),('attempts',False),('finishes',11),
               ('completionRate',-1),('completionRate',40),('completionRate',float('nan')),
               ('avgFinishHops',float('inf')),('title',{'text':'unexpected'}),
               ('title','x'*401),('title','example@example.invalid'),('doi','https://invalid.example/a'),
               ('year',True),('roomCode','synthetic')]
        for key,value in cases:
            with self.subTest(field=key):
                data=stats()
                data['hardestTargets']=[{**aggregate(),key:value}]
                with self.assertRaises(ValueError): validate_stats(data)

    def test_privacy_threshold_and_bounds(self):
        for key,value in [('minimumRooms',1),('schemaVersion',True),('generatedAt','2026-02-31T00:00:00Z'),
                          ('definition',{}),('leaderboard',{}),('popularTargets',[{}]*101)]:
            data=stats();data[key]=value
            with self.subTest(field=key),self.assertRaises(ValueError):validate_stats(data)
        for record in [dict(player='synthetic@example.invalid',wins=1,finishes=1,bestMs=100),
                       dict(player='Synthetic',wins=2,finishes=1,bestMs=100),
                       dict(player='Synthetic',wins=1,finishes=1,bestMs=-10)]:
            data=stats();data['leaderboard']=[record]
            with self.assertRaises(ValueError):validate_stats(data)
        data=stats();data['leaderboard']=[dict(player='Synthetic',wins=1,finishes=1,bestMs=100)]
        validate_stats(data)
        with self.assertRaises(ValueError):publication_gate(data)

    def test_doi_path_normalization_is_rejected(self):
        for doi in ['10.1234/one/../two','10.1234/one/./two','10.1234/one/%2e%2e/two']:
            data=stats()
            data['hardestTargets']=[{**aggregate(),'doi':doi}]
            with self.subTest(doi=doi),self.assertRaises(ValueError):validate_stats(data)
            self.assertFalse(dataset.valid_doi(doi))
        self.assertTrue(dataset.valid_doi('10.1234/a.b/c'))

    def test_duplicate_and_nonfinite_json(self):
        with self.assertRaises(ValueError):json.loads('{"a":1,"a":2}',object_pairs_hook=no_duplicate_keys)
        with self.assertRaises(ValueError):json.loads('{"a":NaN}',parse_constant=reject_constant)

    def test_dataset_text_and_manifest_types(self):
        manifest=dataset.validate_site()
        entry=manifest['datasets'][0]
        graph=json.loads((dataset.PLAY/entry['file']).read_text())
        for field in ['title','authors']:
            changed=copy.deepcopy(graph)
            changed['papers'][0][field]='synthetic@example.invalid'
            with self.assertRaises(ValueError):dataset.validate_graph(changed)
        changed=copy.deepcopy(graph);changed['schemaVersion']=True
        with self.assertRaises(ValueError):dataset.validate_graph(changed)
        with self.assertRaises(ValueError):dataset.validate_entry({**entry,'paperCount':True})

if __name__=='__main__':unittest.main()
