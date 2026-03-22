"""
Model ranking utility — picks the best available LLM model for chat.
Scoring: parameter count (higher = better), non-chat models excluded.
"""
import re
from typing import Callable

# Models containing these keywords are utility models, not suitable for chat
_NON_CHAT_KEYWORDS = ('embed', 'safeguard', 'rerank', 'classifier')

# Param-count patterns, tried in order (higher-specificity first)
_PARAM_PATTERNS: list[tuple[str, Callable[[re.Match], float]]] = [
    (r'(\d+)x(\d+)b', lambda m: int(m.group(1)) * int(m.group(2))),  # e.g. 8x7b MoE
    (r'(\d+\.?\d*)b', lambda m: float(m.group(1))),                   # e.g. 70b, 3.8b
]


def _score_model(name: str) -> float:
    """Return a numeric score for `name`. Non-chat models return -1.0."""
    name_lower = name.lower()
    if any(kw in name_lower for kw in _NON_CHAT_KEYWORDS):
        return -1.0
    for pattern, extractor in _PARAM_PATTERNS:
        m = re.search(pattern, name_lower)
        if m:
            return extractor(m)
    return 0.0  # unknown size — neutral score, still usable


def pick_best_model(models: list[str]) -> str:
    """Return the highest-ranked chat model from `models`, or '' if empty."""
    if not models:
        return ''
    chat_models = [m for m in models if _score_model(m) >= 0]
    candidates = chat_models if chat_models else models
    return max(candidates, key=_score_model)
