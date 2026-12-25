"""The language a text is written in, as code on the server tells it, so nothing goes out to
learn it (D35)."""

import re
from functools import cache

from lingua import IsoCode639_1, Language, LanguageDetectorBuilder

# No detector tells these apart in a short text, and whoever reads one of them reads them all.
SAME = {"bs": "hr", "sr": "hr"}
SAMPLE = 1000
SURE = 0.5
# Over a text in two languages the detector's confidence still names one, often a third that
# fits neither part (an English template around a few Croatian words read as Norwegian at
# 0.999). So the text is cut into the parts the detector tells apart, whose languages it mixes
# up among CLOSE ones and names worse than its confidence over a whole text does. A text of one
# group is named by that confidence; in a mixed one the group that holds MOST of the letters
# leads, and which language of the group it is the confidence over its parts tells, at SURE.
CLOSE = [{"hr", "sl", "mk"}, {"nb", "nn", "da", "sv"}, {"cs", "sk"}, {"id", "ms"}, {"af", "nl"}]
MOST = 0.6
# What a text carries besides its words: links, addresses, the long tokens that track a
# newsletter's reader and the invisible characters that pad its preview. Left in, they outweigh
# a short text's words and turn the detector to a language nobody wrote.
NOISE = re.compile(
    r"\[([^\]]*)\]\([^)]*\)|<[^>\s]*>|<!--.*?-->|https?://\S+|www\.\S+|\S+@\S+|\S{25,}"
    r"|[\u00ad\u034f\u180e\u200b-\u200f\u2060-\u2064\ufeff]+"
)
LETTER = re.compile(r"[^\W\d_]", re.U)


@cache
def _detector():
    return LanguageDetectorBuilder.from_all_languages().build()


def _code(language: Language) -> str:
    code = language.iso_code_639_1.name.lower()
    return SAME.get(code, code)


def confident_language(text: str, minimum: float) -> str | None:
    """Classify a single passage, leaving ambiguous technical vocabulary undecided."""
    best = _detector().compute_language_confidence_values(text)[0]
    return _code(best.language) if best.value >= minimum else None


KNOWN = sorted({_code(language) for language in Language.all()})


def name_of(code: str) -> str:
    """The language's English name, which a model is told."""
    return Language.from_iso_code_639_1(IsoCode639_1.from_str(code)).name.title()


def _group(code: str) -> frozenset:
    return frozenset(next((group for group in CLOSE if code in group), {code}))


def _sums(found) -> dict[str, float]:
    sums: dict[str, float] = {}
    for each in found:
        code = _code(each.language)
        sums[code] = sums.get(code, 0) + each.value
    return sums


def language_in(text: str) -> str | None:
    """The language of the text's start, or None where too little of it or too mixed to tell."""
    sample = NOISE.sub(lambda found: found[1] or " ", text)[:SAMPLE]
    if len(LETTER.findall(sample)) < 2:
        return None
    detector = _detector()
    parts = [
        (sample[part.start_index : part.end_index], _group(_code(part.language)))
        for part in detector.detect_multiple_languages_of(sample)
    ]
    letters: dict[frozenset, int] = {}
    for text, group in parts:
        letters[group] = letters.get(group, 0) + len(LETTER.findall(text))
    if len(letters) <= 1:
        sums = _sums(detector.compute_language_confidence_values(sample))
        best = max(sums, key=sums.__getitem__, default=None)
        return best if best and sums[best] >= SURE else None
    leading = max(letters, key=letters.__getitem__)
    if letters[leading] < MOST * sum(letters.values()):
        return None
    own = " ".join(text for text, group in parts if group == leading)
    sums = _sums(detector.compute_language_confidence_values(own))
    best = max(leading, key=lambda code: sums.get(code, 0))
    return best if sums.get(best, 0) >= SURE else None
