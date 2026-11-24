# Chooneh product image policy (agreed design)

- Product detail images: full available width, native aspect ratio, no automatic crop/zoom/blur, natural height.
- Thumbnail strip: below the image, horizontally scrollable, round and borderless.
- Product creation AND editing backend: validate image dimensions server-side at upload; reject images with height/width > 2.0. Also validate the same rule in client UI for fast feedback. Do not auto-crop, and do not delete existing uploaded images.
- The server-side validation is a **future implementation requirement**, not implemented by this gallery-only patch.
- Consider a separate reasonable maximum width/height or file size to prevent oversized uploads; keep existing media storage limits.
