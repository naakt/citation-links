"""Opt-in perimeter for a dedicated Debian 13 game host. Run with python3 -I."""
import argparse
import fcntl
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import platform
import re
import subprocess
import sys

BASELINE = Path('/etc/sysctl.d/90-citation-guard.conf')
SETTINGS = {
    'kernel.dmesg_restrict': 1,
    'kernel.kptr_restrict': 2,
    'fs.protected_hardlinks': 1,
    'fs.protected_symlinks': 1,
    'net.ipv4.icmp_echo_ignore_broadcasts': 1,
    'net.ipv4.icmp_ignore_bogus_error_responses': 1,
}
PROFILE = ''.join(f'{key} = {value}\n' for key, value in SETTINGS.items())
ROOT = Path('/etc/citation-guard')
RULES = ROOT / 'ingress.nft'
STATE = ROOT / 'state.json'
UNIT = Path('/etc/systemd/system/citation-guard.service')
TIMER = 'citation-guard-revert'
TABLE = 'citation_guard'
NFT = '/usr/sbin/nft'
DELETE = [NFT, 'delete', 'table', 'inet', TABLE]
SERVICE = f"""[Unit]
Description=Citation VPS ingress filter
DefaultDependencies=no
After=local-fs.target nftables.service
Before=network-pre.target shutdown.target
Wants=network-pre.target
Conflicts=shutdown.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart={NFT} -f {RULES}

[Install]
WantedBy=multi-user.target
"""


def require(ok, message):
    if not ok:
        raise ValueError(message)


def run(*args, data=None):
    return subprocess.run(args, input=data, text=True, stdout=subprocess.PIPE,
                          check=True, env={'PATH': '/usr/sbin:/usr/bin:/sbin:/bin',
                                           'LC_ALL': 'C'}).stdout


def port(value):
    require(re.fullmatch(r'[0-9]{1,5}', value) and 0 < int(value) <= 65535,
            'Invalid TCP port')
    return int(value)


def connection():
    fields = os.getenv('SSH_CONNECTION', '').split()
    require(len(fields) == 4, 'Use direct SSH and preserve SSH_CONNECTION through sudo')
    ipaddress.ip_address(fields[0])
    ipaddress.ip_address(fields[2])
    port(fields[1])
    return port(fields[3]), hashlib.sha256(' '.join(fields).encode()).hexdigest()


def ssh_ports(current, extras):
    run('/usr/sbin/sshd', '-t')
    config = run('/usr/sbin/sshd', '-T')
    for line in config.splitlines():
        if line.startswith(('passwordauthentication ', 'kbdinteractiveauthentication ',
                            'permitrootlogin ', 'pubkeyauthentication ')):
            print('SSH default (unchanged):', line)
    ports = {port(p) for p in re.findall(r'^port (\d+)$', config, re.M)}
    require(ports and 'pubkeyauthentication yes' in config.splitlines(),
            'Review SSH public-key authentication and listener configuration first')
    listeners = set()
    for line in run('ss', '-Hlnpt').splitlines():
        if '"sshd"' in line:
            listeners.add(port(line.split()[3].rsplit(':', 1)[1]))
    require(current in listeners, 'Cannot verify the active server port as a direct sshd listener')
    return sorted(ports | listeners | {current} | {port(p) for p in extras})


def render(interface, ports):
    require(re.fullmatch(r'[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,14}', interface)
            and interface != 'lo', 'Invalid external interface')
    allowed = ', '.join(map(str, sorted({80, 443} | {port(str(p)) for p in ports})))
    # After connection tracking and before Docker destination NAT.
    return f"""create table inet {TABLE}
table inet {TABLE} {{
    chain ingress_filter {{
        type filter hook prerouting priority -150; policy accept;
        iifname != "{interface}" return
        ct state established,related accept
        meta l4proto {{ icmp, ipv6-icmp }} accept
        udp sport 67 udp dport 68 accept
        udp sport 547 udp dport 546 accept
        ct state invalid drop
        tcp dport {{ {allowed} }} ct state new accept
        counter drop
    }}
}}
"""


def present():
    return f'table inet {TABLE}' in run(NFT, 'list', 'tables').splitlines()


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def exclusive(path, text):
    with path.open('x') as out:
        out.write(text)


def baseline(remove=False):
    # No forwarding, routing, SSH, user, or container namespace settings.
    if BASELINE.is_symlink() or BASELINE.exists():
        require(not BASELINE.is_symlink() and BASELINE.read_text() == PROFILE,
                'Existing sysctl file differs. Inspect manually')
    if remove:
        BASELINE.unlink(missing_ok=True)
        print('Profile removed. Live protections remain until reboot.')
        return
    for key in SETTINGS:
        run('sysctl', '-n', key)
    if not BASELINE.exists():
        exclusive(BASELINE, PROFILE)
    run('sysctl', '-p', str(BASELINE))
    for key, expected in SETTINGS.items():
        require(run('sysctl', '-n', key).strip() == str(expected), 'Check sysctl ' + key)
    print('Host protections applied. Verify again after reboot.')


def trial(interface, extras, apply):
    require(not ROOT.exists() and not UNIT.exists() and not UNIT.is_symlink()
            and not present(), 'Existing guard or name collision. Inspect before continuing')
    current, session = connection()
    ports = ssh_ports(current, extras)
    rules = render(interface, ports)
    require((Path('/sys/class/net') / interface).is_dir(), 'Missing external interface')
    run(NFT, '--check', '-f', '-', data=rules)
    print(rules, flush=True)
    if not apply:
        print('Optional kernel profile (separate baseline command):')
        print(PROFILE)
        for line in run('apt-config', 'dump').splitlines():
            if line.startswith(('APT::Periodic::Unattended-Upgrade ',
                                'APT::Periodic::Update-Package-Lists ')):
                print(line)
        print('Check both daily APT settings and timers per the guide. No changes made.')
        return
    ROOT.mkdir(mode=0o700)
    exclusive(RULES, rules)
    exclusive(STATE, json.dumps(dict(session=session, ports=ports, sha=digest(rules))))
    # The trial cannot survive a reboot. Arm a local rollback before changing traffic.
    run('systemd-run', '--unit=' + TIMER, '--on-active=5min', '--timer-property=AccuracySec=1s',
        *DELETE)
    run('systemctl', 'is-active', '--quiet', TIMER + '.timer')
    run(NFT, '-f', str(RULES))
    print('Trial active for five minutes. Test fresh human and agent logins before confirm.')


def managed():
    require(ROOT.is_dir() and not ROOT.is_symlink() and STATE.is_file(),
            'No managed installation. Inspect any partial files manually')
    state = json.loads(STATE.read_text())
    require(not RULES.is_symlink() and digest(RULES.read_text()) == state['sha'],
            'Rules changed. Inspect manually')
    require(not UNIT.is_symlink() and (not UNIT.exists() or UNIT.read_text() == SERVICE),
            'Unit changed. Inspect manually')
    return state


def confirm():
    state = managed()
    current, session = connection()
    require(session != state['session'] and current in state['ports'],
            'Confirm from a second independent SSH connection on an allowed port')
    require(not UNIT.exists(), 'Already installed or partial setup. Check status')
    run('systemctl', 'is-active', '--quiet', TIMER + '.timer')
    require(present(), 'Trial missing')
    exclusive(UNIT, SERVICE)
    try:
        run('systemctl', 'daemon-reload')
        run('systemctl', 'enable', UNIT.name)
        run('systemctl', 'stop', TIMER + '.timer')
        # A concurrent timer expiration must not leave a persistent untested policy.
        jobs = run('systemctl', 'list-jobs', '--no-legend')
        require(TIMER + '.service' not in jobs and present(), 'Trial expired')
    except BaseException:
        run('systemctl', 'disable', UNIT.name)
        UNIT.unlink()
        raise
    print('Confirmed. The live table stays in place. The unit loads it on the next boot.')


def remove():
    managed()
    if UNIT.exists():
        run('systemctl', 'disable', '--now', UNIT.name)
        UNIT.unlink()
        run('systemctl', 'daemon-reload')
    if TIMER + '.timer' in run('systemctl', 'list-units', '--all', '--no-legend'):
        run('systemctl', 'stop', TIMER + '.timer')
    if present():
        run(*DELETE)
    RULES.unlink()
    STATE.unlink()
    ROOT.rmdir()
    print('Removed only the Citation ingress guard.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['plan', 'trial', 'confirm', 'remove', 'status',
                                            'baseline', 'remove-baseline'],
                        nargs='?', default='plan')
    parser.add_argument('--interface', help='public network interface')
    parser.add_argument('--ssh-port', action='append', default=[], help='additional SSH port')
    args = parser.parse_args()
    require(os.geteuid() == 0, 'Requires root')
    os.umask(0o077)
    distro = platform.freedesktop_os_release()
    require(distro['ID'] == 'debian' and distro['VERSION_ID'] == '13', 'Requires Debian 13')
    require(Path('/run/systemd/system').is_dir(), 'Requires systemd')
    # Serialize operations without creating files during a plan.
    # All checkouts share this directory inode.
    lock = os.open('/etc', os.O_RDONLY | os.O_DIRECTORY)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if args.action in ('plan', 'trial'):
            require(args.interface, 'Specify --interface after checking ip route')
            trial(args.interface, args.ssh_port, args.action == 'trial')
        elif args.action in ('baseline', 'remove-baseline'):
            baseline(args.action == 'remove-baseline')
        elif args.action == 'confirm':
            confirm()
        elif args.action == 'remove':
            remove()
        else:
            print('Boot unit installed:', UNIT.exists())
            print(run(NFT, 'list', 'table', 'inet', TABLE) if present() else 'No active guard')

    finally:
        os.close(lock)


if __name__ == '__main__':
    try:
        main()
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError) as error:
        sys.exit(f'Guard stopped. Check status and the recovery guide. {error}')

