# Chooneh notice — saved design / not activated

Source of truth: `src/storefront/storefront.css` `.chsf-toast` and `src/storefront/StorefrontLanding.tsx` notice markup/state in the supplied final project. This is a reusable **copy** of the current toast, not a replacement; the existing storefront remains unchanged and the seller panel remains unchanged.

## Original behavior
- Trigger: storefront cart button calls `setNotice("سبد خرید هنوز فعال نشده است.")`.
- Visible when `notice` is nonempty, `role="status"`; tap/click dismisses via `setNotice('')`.
- No automatic dismissal, transition or queue in the source. Other storefront actions can replace the text.
- Fixed bottom, safe-area aware, centered, width fitted to text with 20px viewport margins, 14px radius, 10px/17px padding, 12px text, z-index 100.
- Color uses the host app theme tokens: foreground `--ink`, background `--surface`, inverted for toast. Both day/night modes inherit these dynamically.

## Future React usage (not currently wired)
```tsx
import {ChoonehNotice, useChoonehNotice} from './shared/notice/ChoonehNotice';
const notice=useChoonehNotice();
// on a future action: notice.show('متن اعلان');
<ChoonehNotice message={notice.message} open={notice.open} onClose={notice.close} />
```
For a seller page, use the same component and CSS, verify that the seller theme provides `--ink` and `--surface` or override `--chooneh-notice-bg` and `--chooneh-notice-text` with equivalent tokens. This is intentionally **not imported/mounted** anywhere in the current project.

## HTML / JS example
`standalone-demo.html` contains an isolated clickable demo with a day/night toggle. The React component's optional `duration` prop defaults to `0` (no timer) to match the source.
