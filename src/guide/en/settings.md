---
title: Settings
summary: Simple vs advanced, search, and where each control lives.
order: 13
---

# Settings

Settings is grouped by what you are trying to do, not by data model:

- **AI** — providers, combos, models, behaviour.
- **Chat** — styles, skills, agent.md.
- **Appearance** — theme (follows your system by default), accent, interface font, reading font size and motion.
- **General** — language, Advance mode, UI scale, density, corner radius and a studio snapshot.
- **Data** — libraries, Time Machine snapshots, memory, usage, backup and reset.
- **Extend** — plugins, automations, MCP *(advanced mode)*.
- **About** — version, data path, credential vault, guide.

## Search
The search box above the nav finds controls, not just sections: type `cache` to land on the cache rows of the models page. `↑`/`↓` move, `Enter` jumps and focuses the control, `Esc` clears.

## Language
General → Language switches the interface between English (US), English (UK), English (1700s), Bahasa Indonesia, Español, हिन्दी, 日本語 and Pirate English. English (UK) uses British spelling. Every locale is out of beta: the project studio, writing rail and Story Bible reading are translated, and a rare untranslated advanced label falls back to English without a badge. Pirate and 1700s English are voices, so documents and exported EPUBs stay tagged as English.

## Simple vs advanced
Simple is the default. It keeps Chat calm: the header shows the title, model and chat menu; the empty screen offers two starters; and the composer keeps the message box, project attach, model picker and send action. Turn on **Advance mode** in [[settings:general]] (or use *Show advanced settings* in the Settings footer or the palette) to show tools, web research, working modes, thinking, skills, the style picker, the draft estimate and the full header. Advance mode also reveals advanced model parameters and the Extend group. Nothing is removed, and the choice is remembered.

## Scale and appearance
*UI scale* in [[settings:general]] zooms the whole interface and applies when you release the slider, so dragging to a smaller scale stays steady. *Theme*, *Interface font*, *Accent color*, *Chat font size* and *Motion* in [[settings:appearance]] apply instantly and are saved locally.

## Time Machine
[[settings:data]] keeps up to 12 whole-library snapshots. One is taken before a schema upgrade, an import, a reset or a restore, plus a daily copy and any *Snapshot now*. Restoring asks first, saves the current state as another snapshot, then restarts into the chosen copy. Snapshots are per library, so restoring one library never touches another.

## Reset
Each section can reset its own defaults. *Reset all data* in [[settings:data]] deletes everything; a *Before reset* snapshot is taken automatically, but export first if the data matters.
