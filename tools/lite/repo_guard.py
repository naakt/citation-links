"""Reject likely private tracked paths/types, with deliberately redacted output."""
from pathlib import PurePosixPath, Path
import subprocess
import sys

PRIVATE_DIRS = {'.ssh','.aws','.gnupg','imports','backups','secrets','credentials','private','exports','node_modules'}
BLOCKED_SUFFIXES = {'.db','.sqlite','.sqlite3','.db-wal','.db-shm','.sqlite-wal','.sqlite-shm',
                    '.pem','.key','.p12','.pfx','.kdbx','.log','.bak','.backup','.zip','.tar','.gz',
                    '.7z','.rar','.dump','.jsonl','.csv','.xlsx'}
BLOCKED_NAMES = {'id_rsa','id_ed25519','credentials.json','secrets.json','token.json','passwords.txt','.netrc'}

def safe_path(name):
    p=PurePosixPath(name.lower())
    return (not any(part in PRIVATE_DIRS for part in p.parts)
            and not p.name.startswith(('.env','credentials.','secrets.'))
            and p.name not in BLOCKED_NAMES
            and not any(suffix in BLOCKED_SUFFIXES for suffix in p.suffixes))

def validate(paths,root=Path('.')):
    for name in paths:
        if not safe_path(name): return False
        path=root/name
        # The repository is intentionally text-only. Check bytes without printing.
        if path.is_symlink() or not path.is_file() or path.stat().st_size>10*1024*1024: return False
        try:
            if b'\x00' in path.read_bytes(): return False
            path.read_text(encoding='utf-8')
        except (UnicodeError,OSError): return False
    return True

def main():
    paths=subprocess.check_output(['git','ls-files','-z']).decode().split('\0')
    if not validate(filter(None,paths)):
        print('Tracked-file policy failed; inspect privately (paths and contents withheld).',file=sys.stderr)
        return 1
    print('Tracked-file policy passed.')
    return 0
if __name__=='__main__': sys.exit(main())
