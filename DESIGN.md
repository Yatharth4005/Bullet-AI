# Bullet AI design system

One direction for the desktop app and the website: **control room and drawing sheet**.
The product builds plant dashboards, so the look borrows from that world rather than
from generic SaaS: graphite control panels, engineering drawings, instrument tags.

## Words
Calm, exact, industrial. The previewed dashboard is always the loudest thing on screen.

## Colour
- One accent: signal orange. `#f4743b` on dark (desktop), `#d9480f` on paper (web).
  Kept scarce: logo, primary action in the app, callout balloons, focus ring.
- Desktop: one steel hue stepped in lightness. Panels `#16181b`, wells (editor,
  inputs) `#0f1113`, popovers `#22262b`. Edges are translucent white hairlines.
- Web: drafting-paper grey `#f1f2ef`, ink `#121517`, dark panel `#14171a`.
- Status colours (ok green, warn amber, alarm red) mean status only, always with a label.
- No indigo/violet, no gradients, no glows.

## Type
- Headings (web): Archivo Variable at 112% width, weight 600.
- Body and UI: IBM Plex Sans. Tags, addresses, code: IBM Plex Mono.
- Web scale: 13 / 15.5 / 18 / 21 / 34 / 58.

## Shape and depth
- Radius: 3px controls, 8px frames (web); 5px (desktop). Nothing rounder.
- Depth by edges only. No drop shadows on the website.
- Sections on the website start with a full ink rule; headings sit in the left
  margin (4 of 12 columns), content on the right.

## Signature
Engineering-drawing grammar: numbered orange callout balloons on the real product
screenshot, and a ruled title block of facts under the hero.

## Avoid
Eyebrow pills, centred hero stacks, icon-tile feature cards, identical card grids,
floating decorative cards, gradient buttons, pulsing dots, entrance animations.
