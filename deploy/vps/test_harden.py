"""Non-privileged guard tests. Never call host administrative commands."""
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import subprocess

import harden as guard


class GuardTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name)
        root = base / 'guard'
        self.calls = []
        self.table = False
        self.timer = False
        for mock in (
            patch.multiple(guard, ROOT=root, RULES=root/'rules', STATE=root/'state',
                           BASELINE=base/'settings', UNIT=base/'guard.service', run=self.fake),
            patch.dict(os.environ, SSH_CONNECTION='192.0.2.1 5555 192.0.2.2 2222'),
        ):
            mock.start()
            self.addCleanup(mock.stop)

    def fake(self, *args, data=None):
        self.calls.append(args)
        if args == ('/usr/sbin/sshd', '-T'):
            return 'port 2222\npubkeyauthentication yes\n'
        if args[0] == 'ss':
            return 'LISTEN 0 128 *:2222 *:* users:(("sshd",pid=1,fd=3))\n'
        if args[0] == 'systemd-run':
            self.assertEqual(list(args[-5:]), guard.DELETE)
            self.timer = True
        if args[:2] == ('systemctl', 'is-active') and not self.timer:
            raise subprocess.CalledProcessError(3, args)
        if args[:2] == ('systemctl', 'stop'):
            self.timer = False
        if args[:2] == ('systemctl', 'list-units') and self.timer:
            return guard.TIMER + '.timer'
        if args[:2] == (guard.NFT, '-f'):
            self.assertTrue(self.timer)
            self.table = True
        if args[:2] == (guard.NFT, 'list') and self.table:
            return 'table inet citation_guard\n'
        if list(args) == guard.DELETE:
            self.table = False
        if args[:2] == ('sysctl', '-n'):
            return str(guard.SETTINGS[args[-1]])
        return ''

    def launch(self, apply=True):
        with patch.object(Path, 'is_dir', return_value=True):
            guard.trial('ens3', ['2200'], apply)

    def test_plan_and_access(self):
        self.launch(False)
        self.assertFalse(guard.ROOT.exists() or self.table or self.timer)
        rules = guard.render('ens3', guard.ssh_ports(2222, ['2200']))
        self.assertIn('80, 443, 2200, 2222', rules)
        self.assertIn('priority -150', rules)
        self.assertNotIn('flush', rules)
        self.assertNotIn('3000', rules)
        for interface in ['lo', 'eth*', 'eth0";drop', '../etc']:
            with self.assertRaises(ValueError):
                guard.render(interface, [2222])
        for bad in ['0', '65536', '22,3000', '80;']:
            with self.assertRaises(ValueError):
                guard.port(bad)

    def test_unknown_ssh_refused(self):
        os.environ['SSH_CONNECTION'] = '192.0.2.1 4444 192.0.2.2 22'
        with self.assertRaises(ValueError):
            self.launch()
        self.assertFalse(self.table or self.timer or guard.ROOT.exists())

    def test_confirmation_and_removal(self):
        self.launch()
        with self.assertRaises(ValueError):
            guard.confirm()
        self.assertTrue(self.timer)
        self.assertFalse(guard.UNIT.exists())
        os.environ['SSH_CONNECTION'] = '2001:db8::1 4444 2001:db8::2 2222'
        guard.confirm()
        self.assertTrue(self.table and guard.UNIT.exists())
        self.assertFalse(self.timer)
        guard.remove()
        self.assertFalse(self.table or guard.UNIT.exists() or guard.ROOT.exists())

    def test_expired_trial_and_collision(self):
        self.table = True
        with self.assertRaises(ValueError):
            self.launch()
        self.table = False
        self.launch()
        self.table = self.timer = False
        os.environ['SSH_CONNECTION'] = '192.0.2.1 4444 192.0.2.2 2222'
        with self.assertRaises(subprocess.CalledProcessError):
            guard.confirm()
        self.assertFalse(guard.UNIT.exists())
        guard.remove()
        self.assertNotIn(tuple(guard.DELETE), self.calls)

    def test_modified_files_are_preserved(self):
        self.launch()
        guard.RULES.write_text('operator edit')
        with self.assertRaises(ValueError):
            guard.remove()
        self.assertEqual(guard.RULES.read_text(), 'operator edit')
        self.assertTrue(self.timer)

    def test_profile(self):
        guard.baseline()
        guard.baseline()
        self.assertNotIn('forward', guard.BASELINE.read_text())
        guard.baseline(remove=True)
        guard.BASELINE.write_text('operator edit')
        with self.assertRaises(ValueError):
            guard.baseline()
        self.assertEqual(guard.BASELINE.read_text(), 'operator edit')


if __name__ == '__main__':
    unittest.main()

