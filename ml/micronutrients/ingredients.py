"""Reads an ingredients list into shares of the product.

Labels list ingredients from most to least, so the order gives a rough share:
each about 0.7 of the one before. What's in brackets splits its parent's share,
and "contains 2% or less of" caps the rest. Percentages, which UK and EU labels
often give, are used as they are.

packages/backend/src/food/micronutrients.ts reads lists the same way; the cases
in packages/backend/src/food/__fixtures__/micronutrients.json keep them equal.
"""

import re
import unicodedata

NEXT = 0.7
MINOR = 0.01

# Everything from here on is an allergy warning, not an ingredient
WARNING = re.compile(
    r"\b(?:contains?\s*:|contains (?:milk|wheat|soy|egg|tree|peanut|fish|shellfish|sesame)"
    r"|may contain(?! one or more)|allergen|allergy|manufactured (?:in|on)|produced in|made in a|packed in a facility)",
    re.ASCII,
)
TWO_PERCENT = re.compile(
    r"(?:\b(?:contains?|with|and)\s+)?"
    r"(?:\b(?:less than|no more than|under)\s*(?:[12](?:\.0)?|two|one)\s*(?:%|percent)(?:\s*or less)?"
    r"|(?<![\d.])(?:[12](?:\.0)?|\btwo|\bone)\s*(?:%|percent)\s*or less)"
    r"(?:\s*of)?(?:\s*(?:each )?(?:of )?(?:the )?following)?(?:\s*ingredients)?",
    re.ASCII,
)
# Not "2% milk" or "70% cocoa", which say what the ingredient is
PERCENT = re.compile(r"(\d+(?:[.,]\d+)?)\s*%(?!\s*(?:milk|reduced|low|lean|fat|cacao|cocoa|juice|whole))", re.ASCII)
WORD = re.compile(r"[a-z][a-z0-9]*")
# Say how it was grown or cut, not what it is
SKIP = frozenset(
    "a an and or of the in with from for to as by organic natural pure fresh ingredients ingredient "
    "contains contain added each less than following one more may non gmo certified".split()
)
MAX_LENGTH = 5000
DIGITS = "0123456789"


def clean(text: str) -> str:
    text = unicodedata.normalize("NFKD", text[:MAX_LENGTH]).lower()
    return "".join(c for c in text if unicodedata.category(c)[0] != "M")


def words(text: str) -> list[str]:
    return [w for w in WORD.findall(clean(text)) if w not in SKIP]


def _between_digits(text: str, i: int) -> bool:
    return i > 0 and text[i - 1] in DIGITS and text[i + 1 : i + 2] != "" and text[i + 1] in DIGITS


def _tree(text: str) -> list[dict]:
    """Nested items: {"text", "minor", "parts"}."""
    root: list[dict] = []
    stack = [root]
    minor = [False]
    start = 0

    def close(end: int) -> None:
        piece = text[start:end]
        found = TWO_PERCENT.search(piece)
        if found:
            minor[-1] = True
            before, piece = piece[: found.start()], piece[found.end():]
            if words(before):
                stack[-1].append({"text": before, "minor": False, "parts": []})
        if len(stack) > 1 and PERCENT.search(piece) and not WORD.search(piece):
            # "oats (12%)" is about the oats
            stack[-2][-1]["text"] += " " + piece
        elif words(piece):
            stack[-1].append({"text": piece, "minor": minor[-1], "parts": []})

    for i, c in enumerate(text):
        if c in "([{":
            n = len(stack[-1])
            close(i)
            # "(wheat, water)" with nothing before it belongs to the last item
            if len(stack[-1]) == n and n == 0:
                stack[-1].append({"text": "", "minor": minor[-1], "parts": []})
            stack.append(stack[-1][-1]["parts"])
            minor.append(False)
            start = i + 1
        elif c in ")]}":
            close(i)
            if len(stack) > 1:
                stack.pop()
                minor.pop()
            start = i + 1
        elif c in ";:" or (c in ",." and not _between_digits(text, i)):
            close(i)
            start = i + 1
    close(len(text))
    return root


def _share(items: list[dict], whole: float, out: list[tuple[list[str], float]]) -> None:
    stated = []
    for it in items:
        p = PERCENT.search(it["text"])
        value = float(p.group(1).replace(",", ".")) / 100 if p else None
        stated.append(value if value is not None and value < 1 else None)
    weights = []
    rank = 0
    for it, s in zip(items, stated):
        if s is not None:
            weights.append(0.0)
        elif it["minor"]:
            weights.append(0.0)
        else:
            weights.append(NEXT**rank)
        rank += 0 if it["minor"] else 1
    fixed = sum(s for s in stated if s is not None)
    scale = 1 / fixed if fixed > 1 else 1.0
    left = max(0.0, 1 - fixed * scale)
    total = sum(weights)
    for it, s, w in zip(items, stated, weights):
        if s is not None:
            share = s * scale
        elif it["minor"]:
            share = MINOR
        else:
            share = left * w / total if total else 0.0
        out.append((words(it["text"]), share * whole))
        if it["parts"]:
            _share(it["parts"], share * whole, out)


def shares(text: str) -> list[tuple[list[str], float]]:
    """Each ingredient's words and its rough share of the product, 0 to 1."""
    text = clean(text)
    for warning in WARNING.finditer(text):
        before = text[: warning.start()]
        # "vegetable oil (may contain soybean oil)" isn't a warning
        if words(before) and before.count("(") <= before.count(")"):
            text = before
            break
    out: list[tuple[list[str], float]] = []
    _share(_tree(text), 1.0, out)
    return [(w, s) for w, s in out if w]


def terms(name: str, ingredients: str) -> dict[str, float]:
    """What the model sees: each word and pair of words with its share, and the
    words of the product's name ("n:cheddar") as 1."""
    out: dict[str, float] = {}
    for item, share in shares(ingredients):
        pairs = [f"{a} {b}" for a, b in zip(item, item[1:])]
        for t in dict.fromkeys(item + pairs):
            out[t] = out.get(t, 0.0) + share
    for w in words(name):
        out["n:" + w] = 1.0
    return out
