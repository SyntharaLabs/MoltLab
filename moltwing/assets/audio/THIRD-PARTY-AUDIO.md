# Third-party audio provenance and production mastering

All source files remain local and unmodified. `scripts/master_production_combat_audio.py` is the deterministic source of truth for trims, filters, layer levels, durations, limiter, mono conversion, 44.1 kHz rate and PCM16 encoding.

- Kenney, *Impact Sounds* and *Sci-Fi Sounds*, CC0 1.0: `assets/audio/sources/kenney-impact/*.ogg`, `assets/audio/candidates/kenney/*.ogg`. Local licenses: `assets/audio/sources/kenney-impact/License.txt` and `assets/audio/candidates/KENNEY-SCI-FI-CC0.txt`.
- rubberduck, *60 CC0 Sci-Fi SFX*, OpenGameArt, CC0: `assets/audio/sources/rubberduck-60-scifi/sfx_15a.ogg`, `sfx_15b.ogg`, `sfx_15c.ogg`. Local source record: `assets/audio/sources/rubberduck-60-scifi/source-page.html`.

Output mapping: pulse = Kenney punch 004 + rubberduck 15b low body + Kenney gun transient; light = punch 004 + 15b; armor = Kenney metal transient + 15b + punch 000; electric = 15b + Kenney electric crackle; player damage = punch 000 + 15b + Kenney player hit; small kill = 15b + punch 000 + Kenney enemy kill; boost ignition = 15b + Kenney ignition; boost sustain = trimmed/filtered Kenney sustain. Exact numeric processing is intentionally kept executable in the mastering script rather than duplicated here.
