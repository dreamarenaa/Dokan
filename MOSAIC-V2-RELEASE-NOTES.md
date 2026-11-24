# Chooneh horizontal adaptive mosaic — V2

## Fixed after real phone screenshots

- The four grid rows now fit the gallery height *exactly*. There is no independent 54dvh clamp that clips the bottom row or lets it disappear under the product title.
- All real photos are placed first, preserving the product's photo order; decorative tiles are computed only for the genuinely unoccupied cells.
- Two portrait photos occupy a 2×4 / 2×4 layout; two landscape photos occupy a 4×2 / 4×2 layout. Both are visible immediately, with no unnecessary horizontal scrolling.
- One landscape image takes the top 4×3 or 4×2 rows depending on its actual ratio. One portrait image takes the left 1×4, 2×4, or 3×4 columns; a square image may occupy all 4×4 cells.
- Added reproducible per-product decorative shapes, including some rounded united L-shapes, alongside ordinary 1-cell, 2-cell and larger tiles. All use the same neutral theme-driven color, corner radius, and inter-tile gap.
- The image element always uses `object-fit: contain` with maximum dimensions; photographs are not cropped, distorted or rewritten.
- The gallery grows horizontally for larger photo sets. Layout calculations support 40 or more image items, with scroll direction pinned left-to-right regardless of the RTL page.
- A visible first-photo loading state avoids flashing placeholder-only mosaic layouts before intrinsic image dimensions are available.

## Files changed

- `src/storefront/AdaptiveMosaicGallery.tsx`: ratio loading and gallery rendering
- `src/storefront/mosaic-layout.ts`: testable, deterministic 4-row layout engine
- `src/storefront/adaptive-mosaic-gallery.css`: gallery/card geometry and theme
- `src/storefront/product-detail.css`: removed the old conflicting gallery height clamp
- `src/storefront/StorefrontProductDetail.tsx`: stable per-product seed / reset
- `scripts/test-mosaic-layout.mjs`: 1,200 deterministic coverage/layout tests

## Validation

- `node --experimental-strip-types scripts/test-mosaic-layout.mjs` (requires Node 22+) tested 1–40 photos across 30 geometry mixes each: no overlaps, no unfilled cells, no backwards image ordering, all photos included.
- Isolated Chromium layout tests at 393px viewport confirmed exactly four visible rows, no bottom-row overflow, no scroll for 1 or 2 photos, and active horizontal overflow for 10 or 40 photos.

## Important scope

The Chromium checks were performed with an isolated HTML harness using the exact CSS and serialized layout positions. The complete React/server app was **not** started: dependencies were not fully available in this execution environment, and no live database/server was used. After deploying, verify with the product imagery in your own storefront browser.
