import re

_DIGITS_RE = re.compile(r"\D")


def normalize_phone(raw: str) -> str | None:
    """'0722111222' / '+254722111222' / '254722111222' -> '254722111222'.

    Kenyan mobile numbers only (07xx/01xx). Returns None if it doesn't fit that shape,
    rather than guessing — callers treat that as "couldn't normalize".
    """
    digits = _DIGITS_RE.sub("", raw)
    if digits.startswith("254") and len(digits) == 12:
        return digits
    if digits.startswith("0") and len(digits) == 10:
        return "254" + digits[1:]
    if len(digits) == 9 and digits[0] in ("7", "1"):
        return "254" + digits
    return None


_MASKED_RE = re.compile(r"^\+?(?P<lead>\d+)[*xX•]+(?P<tail>\d*)$")
# Fewer visible digits than this and too many people share the pattern to trust it.
_MIN_VISIBLE_DIGITS = 5


def split_masked_phone(raw: str) -> tuple[str, str] | None:
    """'0722***000' -> ('254722', '000'), the digits either side of the hidden ones.

    Since March 2026 M-PESA hides the middle digits of the sender's number. Returns None
    for a full number, or when too little is visible to identify anyone.
    """
    match = _MASKED_RE.match(raw.strip())
    if not match:
        return None
    lead, tail = match.group("lead"), match.group("tail")
    if lead.startswith("0"):
        lead = "254" + lead[1:]
    if not lead.startswith("254") or len(lead) + len(tail) > 11:
        return None
    if len(lead) - 3 + len(tail) < _MIN_VISIBLE_DIGITS:
        return None
    return lead, tail
