# Design rules (direction I, approved at Gate 3.0)

The reference is `design/final/`. Every screen built from Step 3.1 on follows it and these rules.
Where this file and a mockup differ, this file wins; change both together.

```
python -m http.server 8765 --directory design/final      then open http://127.0.0.1:8765
```
| Screen | File |
|---|---|
| Landing page | `index.html` |
| Control room (laptop and phone) | `control-room.html` |
| Fisherman and family phone screens | `phone.html` |
| Sign-in | `signin.html` |
| Search team | `team.html` |
| Harbour | `harbour.html` |
| Admin | `admin.html` |
| Buoy replay | `replay.html` |
| Empty, offline, error and loading states | `states.html` |
| Page not found | `404.html` |

## Idea
A maritime tool that looks calm and exact: white, near-black ink, real sea, one warm accent for
trouble. Map first. Dense where a controller works, very large and simple where a fisherman or
family reads. No purple or blue gradients, no frosted glass, no glow, no emoji icons, no invented
numbers.

## Colour
| Token | Hex | Use |
|---|---|---|
| ink | `#111214` | text, main buttons, the last-fix dot, selected toggles |
| soft | `#4D525B` | secondary text |
| grey | `#63676F` | captions and labels |
| line | `#E7E7E9` | borders and dividers |
| wash | `#F6F6F7` | cards on the landing page, inactive toggle tracks |
| white | `#FFFFFF` | page, panels, floating controls |
| accent | `#C93A17` | late and danger, the AI bar, unread count |
| accent-deep | `#A92F11` | small accent text (passes contrast on white) |
| late-wash | `#FBEEEA` | selected or late row, late pill |
| late-screen | `#BD4A0D` | full family screen when late, search team notice |
| safe | `#17703F` | back safe, always with a tick and words |
| safe-wash | `#E8F4EC` | safe pill and verdict |
| amber | `#F2B441` | "careful" sea-risk level, with `#2B1D00` text |
| stop | `#B3261E` | "danger" sea-risk level |
| own-position | `#1668D8` | the user's own dot on phone maps |

Orange and red mean trouble only. A status is always shape, colour and words together.
The mockups declare `ink`, `soft`, `grey`, `line`, `wash`, `accent`, `accent-deep`, `safe` and `sea`
as CSS variables. Their style sheets also name every other colour once, in the same block; canvas
drawing and scripts still use raw values. The real app declares every colour as a token and uses no
raw hex elsewhere.

## Type
- **Instrument Sans** (400 to 700) for headings, text and controls.
- **Geist** light (200 to 400) only for large figures: areas, clocks, due time.
- **Noto Sans** Telugu, Oriya and Devanagari for local languages, with `lang` set.
- Numbers use tabular figures.
- Landing: h1 34 to 58 px on a laptop, 37 px on a phone; section titles 30 to 46; card titles 24;
  body 15; captions 12.5.
- Control room: body 14, case id 22, key figure 46.
- Fisherman phone: nothing under 14; buttons 20 to 26; sea-risk word 48; due time 92.

## Spacing and layout
- Steps of 4 px: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.
- Landing: content up to 1280 px wide with 32 px side margins (16 on a phone). Sections are 128 to
  160 px apart (80 to 100 on a phone).
- Control room: case list 300 px, map, case panel 340 px (250 / map / 300 below 1180 px).

## Radii
| Size | Use |
|---|---|
| 999px | buttons, pills, toggle tracks, search box |
| 28px | ocean-art panels |
| 24 to 30px | landing cards, sign-in card, phone bottom sheet |
| 16 to 20px | dialogs, popovers, phone notices |
| 12 to 14px | inputs, app windows, map chips, the timeline |
| 8 to 10px | list rows |

## Buttons
Pills, weight 600.
- **Dark** (`ink`, white text): the one main action.
- **Grey** (`#F0F0F2`) or white with a `line` border: everything else.
- **Safe** (green): "I'm back safe", "Found the boat".
- Heights: 44 px or more wherever a finger is used; 64 px for a fisherman's actions and 104 px for
  "I'm back safe". On a laptop with a mouse, the control room may use 30 to 38 px controls.
- A closing or destructive action asks for confirmation in a dialog.

## Chips and pills
Small rounded labels: status (`Overdue`, `At sea`, `Back safe`, `Cancelled`) as icon plus word;
`Demo` with a thin `#E3A27C` border; the forecast kind (`AI forecast` or `Physics forecast`) on
`late-wash`. The two landing headline chips carry a soft shadow and float 3 px.

## Cards and panels
- Landing: `wash` background, 24 px radius, no border; a white inner window shows the feature.
- App screens: panels divided by 1 px `line`. Lists are rows with dividers, not stacked cards.
- Shadows only under things that float over a map or art: chips, timeline, sheet, windows.
- No cards inside cards.

## Icons
Lucide, one stroke weight, inline SVG (`design/final/lib/`).

## Map style
- MapLibre GL, globe projection for the large maps, flat Mercator for small still pictures.
- Sea coloured by real depth, dark `#0C2F55` to shallow `#A5D6CC`; land warm sand `#F1EAD9`;
  coastline `#14566B`, 1.1 px.
- Place names are plain labels with a small dot. No road or building layers.
- The mockups use OpenFreeMap tiles and Terrain Tiles on AWS; the app serves its own PMTiles
  copies of the coastline (to zoom 9) and sea depth. Attribution is always shown.
- The camera is set once per case, to hold all 72 hours, and does not move during playback.

## Drift cloud style
- **50% area:** solid warm fill, radial from `rgb(206,44,6)` in the middle through
  `rgb(247,104,28)` to `rgb(255,200,112)`.
- **90% area:** dashed outline `#FFB784`, 1.8 px, dash 5 4. No fill.
- **Track seen before the last fix:** white line, 1.5 px.
- **Path of the cloud's middle:** white dots.
- **Last fix:** ink dot with a white ring and a tag with the time.
- **Search zones:** white rectangles with a letter badge. A searched zone is hatched.
- **Fishing area a skipper chooses:** soft white-blue fill, dashed white border. It is not a
  warning, so never orange or red.
- Where the 90% area reaches land, a label says "Possible beaching — check shoreline".

## Ocean art
The landing and sign-in backdrop is painted from data, not drawn by hand or generated by an image
model. `design/final/scripts/make_art.py` colours the Bay of Bengal by GLORYS depth and paints
11,000 brush strokes along the GLORYS surface currents averaged over 12 to 15 November 2024.
`make_flow.py` traces the same field for the moving particles, and `make_coast.py` draws the sand
backdrop's coastline from Natural Earth. The credit line under the art names the data and dates.

## Motion
Little, slow, and never needed to understand the page.
- Allowed: the drift cloud growing over time, one opening globe per visit, a soft pulse on a late
  boat, current particles on the art, sections fading in once, a short slide for a new alert or a
  reordered list row, the phone sheet sliding.
- On a phone the landing page's live map starts at the first touch or scroll (or after 8 s), so the
  first screen is not slowed by it. Until the live map is drawn, a still picture of it without
  labels stands in (`public/art/hero-map.webp`, made by `scripts/build-hero-poster.ts`). The
  picture stays if the map or its tiles cannot be had.
- The landing page adds: sections fading and rising once, the big number counting up, the bars
  growing, a soft hover lift, smooth anchor scrolling and a shadow under the stuck header. All of it
  is in `web/components/landing/motion.tsx` and one marked block of `globals.css`
  (`docs/plans/step-3.9-animations.md`). No scroll-driven animation and no moving currents.
- `prefers-reduced-motion` stops all of it: maps open settled, nothing loops, nothing is hidden.
- Web app libraries: Motion, AutoAnimate and at most 2 or 3 React Bits effects on public pages.

## Landing page boats
The landing page's boats have made-up names (Sri Lakshmi is the late one), and one small grey
"Sample data" note in the window's corner says they are made up. The demo keeps its DEMO ids and
badge. Between 768 and 1100 px the headline's lines are further apart, so the two chips stay clear
of each other.

## Phone and laptop
| | Laptop | Phone (900 px and below) |
|---|---|---|
| Control room | list, map, panel side by side | full map, case drawer, bottom sheet |
| Landing | two or three columns | one column, navigation links hidden |
| Fisherman, family, search team | not the target | built for the phone first |
| Harbour, admin | tables | each row becomes a card (below 640 px) |

Fisherman and family screens have one main action each, very large text and a picture beside every
word. Search team screens work one-handed, with actions at the bottom, and offline in the real app.

## Accessibility
- Text contrast at least 4.5:1. Small text in the accent colour uses `accent-deep`.
- Touch targets at least 44 px. A link inside a sentence is the one exception.
- Never colour alone. Visible focus ring. Maps and charts have a text label or a text equivalent.
- Every control works from the keyboard. Alerts are announced (`role="status"` or `alert`).
- Local languages need a native speaker's check before real use; the mockup strings are drafts.

## Screen behaviour
- The landing headline's clock chip shows the time now in India. The headline makes no claim in hours.
- The control room opens at "now" (hours since the drift starts), marked on the slider. The demo's
  slider runs to 72 h and its search plan stays at +24 h. The live slider runs as far as the drift
  run does, and a plan is made for the hour on the slider.
- The live map draws the engine's own cell edges, not smoothed shapes, so it can break into patches.
- The opening globe shows once per browser session in the live control room, never with reduced motion.
- A phone screen with a main action is as tall as the phone: the content scrolls above the
  button, which keeps clear of the phone's safe areas and covers nothing.
- A web page cannot send GPS in the background. The at-sea screen says to keep the page open, and
  offers "Keep screen on" (Screen Wake Lock), off by default, with a note about the battery.
  Closing the page or locking the phone stops the positions.
- A late boat with an open case shows the family "Search started" and a small "Add information"
  link in place of the report button. Every timeline row has a date and a time.
- A signed-in fisher or family member has an "Alerts on this phone" switch. It says why it cannot
  be used: blocked in the phone's settings, or an iPhone that needs the Home Screen icon first.
  The demo has no such switch.
- The sea-risk card shows the worst of the next 24 hours at the boat's harbour: the level, waves,
  wind, gusts, when the forecast was made, "Not an official warning" with INCOIS and IMD links, and
  that official warnings come first. With no fresh, complete forecast it shows the links only and
  no level. The demo keeps made-up values and three buttons to see each level.
- The replay (`/replay`) follows `replay.html`, with a slider to 72 h in 3 h steps, a small table for
  24, 48 and 72 h, and the engine's exact cell areas. The camera widens to the real track only when it
  is revealed. It is public, real past data only, and never shows invented boats or live cases.
  A small still locator of India's east coast sits top left, with a box round what the map shows, and
  the two nearest harbours are named when in view. `replay.html` shows the earlier layout.
- Phones get a section menu on the landing page and "Call owner" on the closed case sheet.

- Search team (Step 3.5) adds to `team.html`, which shows the earlier layout: "Start sweep" and
  "Report sighting" above the main button, a status line saying what is saved and what is waiting,
  the suggested sweep as dashed white lanes, the recorded path in the own-position blue, and a
  sighting form that takes the place of the buttons. The buttons scroll inside the lower part if
  the phone is short. "Found the boat" says that the control room will be told, not the family.
- With no signal the team screen says when the zone was last read, and says if the map was not
  saved. A report is shown as sent only after the server has it.

## Sign-in by role
One sign-in screen, no role picker. Fishers, family and searchers use a phone number and SMS code;
officers and admin use email and password. The account's role decides the screen it opens:
fisher and family to their phone screens, searcher to the team screen, harbour officer to the
harbour page, controller to the control room, admin to admin. The server enforces this; a direct
link to another role's page is refused. (The mockup only imitates it with demo numbers.)

## Demo mode and real mode
- **Demo:** the landing page's "Try the live demo" opens the control room with invented boats and a
  replay of past sea data, without sign-in. Every such screen is marked `Demo`. No demo action
  calls, messages or alerts anyone.
- **Try as…:** the sign-in screen's "Demo accounts" fold-out has one button per role. It signs
  nobody in; the role's screens show made-up data, carry the `Demo` badge and offer "Leave the
  demo" (an icon on a phone).
- **Real:** only after sign-in, only the user's own data, and no invented values anywhere.
- The two never mix on one screen.

## Performance rules
- **One live map per page.** A map that does not need to move is drawn once, copied to a still
  picture and removed (`KIT.freeze` in `map-kit.js`).
- Small maps and frames load only when near the screen, one at a time, and never during a scroll.
- The one exception is the phone board, a design sheet showing many phones: its maps are created
  when near and destroyed when far. No app screen needs this.
- Art is served as WebP, with a small copy for small uses.
- Animate only `transform` and `opacity`; pause canvas animation when off screen.
- Aim for 55 frames a second or more on a mid-range laptop. Measure it, do not assume it.

## Honesty on screen
- Drift accuracy is measured on real NOAA drifting buoys, not missing boats. Say so beside it.
- Boat wind push uses US Coast Guard leeway coefficients (OpenDrift's table), not Indian-boat
  measurements.
- Without a drifting track the AI did not beat physics, so physics is used and labelled.
- Search chances are the model's own estimate, not tested on real searches.
- The sea-risk card is not an official warning and always links INCOIS and IMD.
- Every ML number comes from a script in `ml/`; `design/final/scripts/test_page_numbers.py`
  checks the ones typed into the mockups.
- Before a page goes live it shows only features that are built.
