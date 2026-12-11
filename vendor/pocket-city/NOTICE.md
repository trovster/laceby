# Pocket City drawing kit

Copyright (c) 2026 April Zhu (Pocket City and Pocket Nature).
Source: https://april-zhu.com/pocketcity — copied from the installed Pocket City skill on 10 December 2026.
Licensed under PolyForm Noncommercial 1.0.0. The upstream licence, including the iso-figure MIT notice, is in LICENSE.
This is a personal, non-commercial project. Map data © OpenStreetMap contributors, ODbL.

The six kit files are unchanged. `src/pocket-city/engine.ts` assembles them in the skill's build order,
as in the neighbouring Mulberries project. Its three documented source substitutions make trees deterministic
across independently rendered tiles. Our `terrain.js` extension replaces the square display plinth with continuous
ground, limits foliage detail, and uses the kit's shapes for sports markings. Our roof adapter clips the kit's
roof slopes to measured house footprints. The compass and option drawings
are reused from the neighbouring Mulberries project. `landmarks.js` uses the standard
landmark extension. The worker crops the picture into tiles and applies the requested soft village boundary.
`tools/map/prepare.py` uses the vendored upstream fetch/plot/prep scripts to prepare spatial data chunks.

Changes to the page shell and map controls belong to Laceby, rather than the upstream standalone Pocket City page.
