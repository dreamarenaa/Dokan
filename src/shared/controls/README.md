# Chooneh shared UI archive — saved, NOT activated

This directory is an additive design-library snapshot. **Nothing imports it in the live app.** Storefront and seller panel remain unchanged.

## Contents
- `ChoonehControls.tsx`: reusable controlled toggle, search, select/dropdown, expandable filter panel, and seller-style setting card (tax card example).
- `chooneh-controls.css`: standalone scoped design tokens and styles for light/dark mode; import only when ready.
- `standalone-demo.html`: interactive browser preview of the controls and tax card, with theme toggle.
- `original-storefront-controls.css.txt`: COMPLETE source CSS snapshot (including all overrides, media queries, dark-theme selectors).
- `original-storefront-filter-source.tsx.txt`: ORIGINAL filter JSX and state wiring excerpt.
- `original-seller-card.css.txt`: COMPLETE seller CSS snapshot to preserve exact cascade.
- `original-seller-tax-card.tsx.txt`: original tax card excerpt.
- `original-seller-card-component.tsx.txt`: original ClubCard implementation.

The extracted React controls are reusable adaptations, not byte-for-byte replacements for original production components. For exact visual parity when migrating, compare the original snapshots and test at all breakpoints, both themes, and keyboard focus. The demo is not linked to seller data and does not save settings. No active screen has been changed.
