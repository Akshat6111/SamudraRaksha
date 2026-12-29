# Step 3.9 — animations on the landing page

## Added
| Motion | What it does | Where |
|---|---|---|
| Fade and rise | Each section comes up 16 px once, 0.5 s, items 60 ms apart | `motion.tsx`, elements marked `data-reveal` |
| Counting number | 938 counts from 0 when first seen | `motion.tsx`, `data-count` |
| Growing bars | The four comparison bars grow from the left | `motion.tsx`, `data-bar` |
| Hover lift | Buttons, the two cards, the family panel and the alert window rise 2 to 3 px | `globals.css`, "landing motion" |
| Smooth anchors | Header links scroll instead of jumping | `globals.css`, "landing motion" |
| Header shadow | A soft shadow once the page is scrolled | `motion.tsx` + `globals.css` |

Already on the page before this step: the two headline chips float, and the late dot pulses.

## Turning it off
Delete `web/components/landing/motion.tsx`, the `<LandingMotion />` line in `web/app/page.tsx` and the
block marked "landing motion" in `web/app/globals.css`. The page is complete without them.
With "reduce motion" set on the device, none of it runs.

## Three extras to choose from (none built)
1. **Opening globe.** The hero map starts as a turning globe and flies to the late boat, as the demo
   control room already does. Most striking; costs the most on a slow phone.
2. **Moving currents.** Faint particles drift along the real currents the ocean art was painted from
   (`design/final/motion.js` has it). Needs about 60 KB of line data and keeps a canvas animating.
3. **Buoy track draws itself.** When the proof panel comes into view, the real track runs from 0 to
   48 h once. Cheapest of the three, and it explains something.
