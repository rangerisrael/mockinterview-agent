---
name: ui-design
description: Design, restyle and review professional, beautiful, accessible UI (layout, typography, color, spacing, dark mode, components, motion). Use when the user asks to improve how an app looks, create a design system or theme, polish a page, fix visual inconsistency, or audit UI quality and accessibility.
---

# UI Design

Produces consistent, polished interfaces by working from a small design system instead of ad-hoc styling. Default stack here: Next.js + Tailwind CSS v4. Adapt tokens to any stack.

## Workflow

1. **Inspect first.** Read the existing components, `globals.css`, and layout. Note what already exists (colors, radii, fonts). Extend it; do not restyle blindly.
2. **Define or confirm tokens** (see `references/design-tokens.md`): one brand color, a neutral scale, semantic colors (success/warning/danger), type scale, 4px spacing scale, radius, shadow. Put them in CSS variables / Tailwind `@theme`, never as scattered hex values.
3. **Design the hierarchy.** Decide the single primary action per screen, group related content in cards/sections, and let size, weight and whitespace (not borders and color) carry importance.
4. **Build with reusable primitives** (Button, Card, Input, Badge, Tabs, Modal). Style once, reuse everywhere. Include all states: hover, focus-visible, active, disabled, loading, error, empty.
5. **Verify**: run `python .claude/skills/ui-design/scripts/check_contrast.py <fg> <bg>` for text/background pairs, walk the checklist below, test light and dark mode, and a 375px-wide viewport. Take a screenshot if a browser tool is available.
6. **Summarize** what changed and why, and list anything not verified.

## Principles (the short version)
- **Hierarchy:** one focal point per view. Max 3 text sizes per section.
- **Whitespace:** generous and consistent. When unsure, add space before adding borders.
- **Alignment and grid:** align to a shared left edge; constrain reading width (`max-w-prose` / 65-75ch, page content ~`max-w-5xl`).
- **Color:** neutral surfaces, one accent used sparingly for actions and focus. Never rely on color alone for meaning.
- **Typography:** one sans family (two max). Body 16px/1.5-1.7; headings tighter (1.2-1.3) with slight negative tracking when large; limit weights to 400/500/600/700.
- **Consistency:** same radius, shadow and spacing steps everywhere.
- **Feedback:** every action gets a visible response (loading, success, error) within 100ms; transitions 150-250ms, ease-out; respect `prefers-reduced-motion`.
- **Restraint:** no gradients-on-everything, no more than two shadows, no decoration without purpose.

## Quality checklist
**Visual**
- [ ] Clear primary action; secondary actions visibly quieter
- [ ] Spacing uses the scale only (4/8/12/16/24/32/48/64)
- [ ] Consistent radius and shadow; icons one style and size set
- [ ] Empty, loading and error states designed, not blank

**Accessibility (WCAG AA)**
- [ ] Text contrast >= 4.5:1 (large text >= 3:1); UI borders/icons >= 3:1
- [ ] Visible `:focus-visible` ring on all interactive elements
- [ ] Touch targets >= 44x44px; labels on all inputs; meaningful `alt`/`aria-label`
- [ ] Works with keyboard only; heading order is logical
- [ ] Dark mode checked separately (don't just invert; lower surface contrast, desaturate accents)

**Responsive**
- [ ] No horizontal scroll at 375px; layout reflows (stack to column)
- [ ] Text readable without zoom; tap-friendly spacing

**Performance feel**
- [ ] Optimized images (`next/image`), font `display: swap`, no layout shift

## Guardrails
- Don't change behavior or copy while restyling unless asked.
- Don't add heavy UI libraries when Tailwind + a few primitives suffice; if the project already uses a library, use it.
- Never ship unchecked contrast; verify with the script.
- Keep suggestions concrete: give exact classes/values, not adjectives.

## References
- `references/design-tokens.md`: ready-to-paste token set (Tailwind v4 `@theme`), type and spacing scales, component recipes.
- `scripts/check_contrast.py`: WCAG contrast ratio calculator.
