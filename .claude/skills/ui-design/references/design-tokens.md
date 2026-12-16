# Design tokens and component recipes

## Tailwind v4 theme (paste into `globals.css`)

```css
@import "tailwindcss";

:root {
  --bg: #fafafa;          /* page */
  --surface: #ffffff;     /* cards */
  --surface-2: #f4f4f5;   /* subtle fills */
  --border: #e4e4e7;
  --text: #18181b;
  --text-muted: #52525b;  /* 7.7:1 on white */
  --brand: #4f46e5;       /* indigo-600, 6.3:1 with white text */
  --brand-hover: #4338ca;
  --success: #15803d;
  --warning: #b45309;
  --danger: #b91c1c;
  --ring: #6366f1;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #09090b; --surface: #18181b; --surface-2: #27272a; --border: #3f3f46;
    --text: #fafafa; --text-muted: #a1a1aa; --brand: #818cf8; --brand-hover: #a5b4fc;
    --success: #4ade80; --warning: #fbbf24; --danger: #f87171; --ring: #818cf8;
  }
}

@theme inline {
  --color-bg: var(--bg);
  --color-surface: var(--surface);
  --color-surface-2: var(--surface-2);
  --color-border: var(--border);
  --color-fg: var(--text);
  --color-muted: var(--text-muted);
  --color-brand: var(--brand);
  --color-brand-hover: var(--brand-hover);
  --color-success: var(--success);
  --color-warning: var(--warning);
  --color-danger: var(--danger);
  --radius-card: 1rem;
  --radius-control: 0.625rem;
  --shadow-card: 0 1px 2px rgb(0 0 0 / 0.04), 0 4px 16px rgb(0 0 0 / 0.06);
}

body { background: var(--bg); color: var(--text); }
:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
```

## Scales

| Token | Values |
|---|---|
| Spacing | 4, 8, 12, 16, 24, 32, 48, 64 px (Tailwind 1, 2, 3, 4, 6, 8, 12, 16) |
| Type | 12 (caption), 14 (small/UI), 16 (body), 18 (lead), 24 (h3), 30 (h2), 36-48 (h1) |
| Line height | body 1.6, headings 1.2-1.3 |
| Radius | controls 10px, cards 16px, pills 9999px |
| Elevation | 0 (flat), 1 (card), 2 (popover/modal); no more |
| Motion | 150ms hover, 200ms enter, ease-out |

## Component recipes (Tailwind)

**Button (primary)**
`inline-flex items-center justify-center rounded-control bg-brand px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-hover focus-visible:outline-2 disabled:opacity-50 disabled:cursor-not-allowed`

**Button (secondary)**
`rounded-control border border-border bg-surface px-5 py-2.5 text-sm font-medium hover:bg-surface-2`

**Card**
`rounded-card border border-border bg-surface p-6 shadow-card`

**Input**
`w-full rounded-control border border-border bg-surface px-3 py-2 text-sm placeholder:text-muted focus-visible:border-brand`

**Badge**
`inline-flex rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-muted`

**Page container**
`mx-auto w-full max-w-3xl px-4 py-10 sm:px-6` (use `max-w-5xl` for dashboards)

## Layout patterns
- **Form page:** single column, labels above inputs, 16px between fields, primary button left-aligned at the end.
- **Dashboard:** 12-col grid, KPI cards on top (3-4 across), main chart, then tables. Muted labels, large numbers.
- **Landing:** hero (headline <= 12 words, one CTA), 3 value props, social proof, final CTA.
- **Results/report:** big headline number, supporting stats in a grid, details in collapsible sections.

## Dark mode notes
Use elevated surfaces (lighter than background), not shadows. Reduce accent saturation, keep text off pure white (#fafafa), and re-check all contrast pairs.
