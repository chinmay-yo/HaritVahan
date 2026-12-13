"""Visual accessibility of the design-token layer (agents.md §8.1): WCAG contrast for text and chart marks in both themes."""
import re
from pathlib import Path

import pytest

CSS = (Path(__file__).resolve().parents[2] / "apps" / "web" / "src" / "styles" / "tokens.css").read_text()


def _block(selector: str) -> dict[str, str]:
    i = CSS.index(selector)
    j = CSS.index("}", i)
    return dict(re.findall(r"--([\w-]+):\s*(#[0-9A-Fa-f]{6})", CSS[i:j]))


THEMES = {"paper": _block(':root, [data-theme="paper"]'), "night": _block('[data-theme="night"]')}


def _lum(h: str) -> float:
    def f(c: float) -> float:
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)


def contrast(a: str, b: str) -> float:
    la, lb = _lum(a), _lum(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


TEXT = [("ink", "paper"), ("ink", "sheet"), ("ink-2", "sheet"), ("muted", "sheet"), ("muted", "sheet-sunk"), ("muted", "paper"),
        ("on-ink", "ink"), ("rail-ink", "rail-bg"), ("st-pass", "st-pass-tint"), ("st-warn", "st-warn-tint"), ("st-fail", "st-fail-tint"),
        ("st-info", "st-info-tint"), ("st-warn", "sheet"),
        ("on-harit", "harit"), ("harit", "sheet"), ("harit", "harit-tint"), ("harit", "paper"), ("ink", "harit-tint")]
MARKS = [("dye-ip", "sheet"), ("dye-ia", "sheet"), ("dye-gp", "sheet"), ("dye-syn", "sheet"), ("dye-ia", "dye-ia-tint"), ("chart-bar", "sheet"), ("flow-link", "sheet")]


@pytest.mark.parametrize("theme", sorted(THEMES))
def test_text_pairs_meet_wcag_aa(theme):
    t = THEMES[theme]
    bad = [(a, b, round(contrast(t[a], t[b]), 2)) for a, b in TEXT if contrast(t[a], t[b]) < 4.5]
    assert not bad, f"{theme}: text contrast below 4.5:1 {bad}"


@pytest.mark.parametrize("theme", sorted(THEMES))
def test_chart_marks_meet_non_text_contrast(theme):
    t = THEMES[theme]
    bad = [(a, b, round(contrast(t[a], t[b]), 2)) for a, b in MARKS if contrast(t[a], t[b]) < 3.0]
    assert not bad, f"{theme}: graphical contrast below 3:1 {bad}"


def test_both_themes_define_the_same_roles():
    assert set(THEMES["paper"]) == set(THEMES["night"])
