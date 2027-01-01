---
title: Story bible
summary: Canon entries, kinds, links and how the model reads them.
order: 8
---

# Story bible

The story bible is per project: characters, locations, items, factions, lore, timeline and outline entries.

## Entries
Each entry has a **kind**, a **title**, **content** (markdown), **tags** and optional **links** to other entries. One fact per entry is what makes retrieval work — a single "everything about the war" entry is hard to search and hard to keep current.

## List and Map views
The Story Bible has two views, switched from the toolbar.
- **List** keeps the library rail: kind tabs, search, New entry and Import, the progress strip, and the editor with Markdown preview, attachments and links.
- **Map** draws a mind map: the project at the centre, one hub per kind, and every entry around its hub. Lines between entries are real links saved on the entry. Drag a node to arrange it, drag the canvas to pan, scroll to zoom, and use Fit to view or Reset layout when it gets crowded.
- Use **Link entries** to connect two nodes: click the first entry, then the target. Remove a link from the inspector or from the entry in List view. Click a node to open the inspector with its preview, tags and links; **Edit entry** returns to List view with that entry open.
- Kind chips hide or show a kind, search narrows the map, and node positions are remembered for each project on this device.

## Tools the model uses
With tools enabled the model can `search_story`, `read_story_bible`, `create_story_entry` and `update_story_entry`. Writes come back as a summary of what changed and the view refreshes itself.

## Attach to a chat
A chat bound to a project receives the project description as context. Pull a specific entry into the composer instead of dumping the whole bible.

## Good canon hygiene
- One subject per entry, named the way you would search for it.
- Update entries when the story changes; stale canon is worse than none.
- Use links for relationships instead of repeating text.
