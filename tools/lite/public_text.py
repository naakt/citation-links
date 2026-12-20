"""Conservative public-artifact checks; not proof of consent or publication rights."""
import re
import unicodedata

# These reject obvious private identifiers/credentials without logging values.
# Ordinary bibliographic names, institutional affiliations and DOI text remain valid.
PRIVATE = re.compile(
    r"(?i)(?:[\w.+-]+@[\w.-]+\.[a-z]{2,}|"
    r"-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|"
    r"\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|"
    r"AKIA[A-Z0-9]{16}|sk-[A-Za-z0-9_-]{20,})\b|"
    r"\b(?:access[_ -]?token|api[_ -]?key|session[_ -]?token|password|"
    r"room[_ -]?code|account[_ -]?id)\s*[:=]\s*\S+)"
)

def public_text(value, minimum, maximum):
    return (
        isinstance(value, str) and minimum <= len(value) <= maximum
        and (not value or bool(value.strip()))
        and not any(unicodedata.category(c) in {"Cc", "Cs"} for c in value)
        and not PRIVATE.search(value)
    )
