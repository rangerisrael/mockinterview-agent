#!/usr/bin/env python3
"""WCAG contrast checker.

Usage: python check_contrast.py <foreground_hex> <background_hex>
Example: python check_contrast.py "#52525b" "#ffffff"
Exit code 0 if AA normal text (4.5:1) passes, else 1.
"""
import sys


def parse(h: str) -> tuple[int, int, int]:
    h = h.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        raise ValueError(f"Invalid hex color: {h!r}")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def luminance(rgb: tuple[int, int, int]) -> float:
    def ch(v: int) -> float:
        c = v / 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (ch(v) for v in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def ratio(fg: str, bg: str) -> float:
    a, b = luminance(parse(fg)), luminance(parse(bg))
    hi, lo = max(a, b), min(a, b)
    return (hi + 0.05) / (lo + 0.05)


def main() -> int:
    if len(sys.argv) != 3:
        print(__doc__)
        return 2
    try:
        r = ratio(sys.argv[1], sys.argv[2])
    except ValueError as e:
        print(e, file=sys.stderr)
        return 2
    print(f"Contrast ratio: {r:.2f}:1")
    print(f"AA  normal text (4.5): {'PASS' if r >= 4.5 else 'FAIL'}")
    print(f"AA  large text / UI (3.0): {'PASS' if r >= 3 else 'FAIL'}")
    print(f"AAA normal text (7.0): {'PASS' if r >= 7 else 'FAIL'}")
    return 0 if r >= 4.5 else 1


if __name__ == "__main__":
    sys.exit(main())
