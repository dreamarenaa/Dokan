# Chooneh badges — saved for future use, NOT active

This folder archives reusable badge design based on the current storefront. No imports or existing UI are changed. The seller panel is untouched.

- `ChoonehBadge.tsx`: reusable React/TSX badge, variants `default`, `compact`, `stock`, `cover`, with disabled state and safe external link behavior.
- `chooneh-badges.css`: isolated styles using existing `--surface`, `--ink`, `--line` theme tokens (light/dark inherit from app).
- `standalone-demo.html`: HTML/CSS/JS sample with a light/dark toggle; illustrative sample, not pixel-perfect app rendering.
- `original-storefront-badge-styles.css.txt`: full **verbatim** storefront stylesheet snapshot to preserve all badge cascade and breakpoint rules for precise later extraction.

Behavior: decorative span by default; if `href` is provided and enabled, renders a link with `noopener noreferrer`; disabled badges are noninteractive. Stock badge has no border and retains the smaller font/padding. These are not alert/toast components. Do not replace existing badges or wire into seller/storefront without explicit request.
