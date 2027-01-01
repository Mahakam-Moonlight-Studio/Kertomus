---
title: Chapters
summary: Drafting, statuses, word counts and version history.
order: 9
---

# Chapters

Chapters hold the manuscript. Each chapter has a title, content, status (`draft`, `revising`, `done`), a position and a word count.

## Writing in the app
Each chapter is a stack of paragraph blocks. Press **Enter** to split a block at the caret, paste text with blank lines to split it into blocks, and use **Add paragraph** at the end of the manuscript. **Save** and the automatic save keep snapshots of the previous chapter text; applying an AI edit saves at once.

The board has four canvas tabs above the page:
- **Preview** renders the chapter as sanitized Markdown (so Agent-canvas formatting shows here) and shows the AI Slop score with its pattern hits.
- **Chapter** is the paragraph block editor with live AI diffs.
- **Blank** is a plain typing canvas for writing by hand. A blank line splits the text into paragraph blocks as you type, and the paragraph at the caret becomes the AI target.
- **Agent** is a Markdown source canvas with toolbar buttons for bold, italic, heading, strike-through, quote, bullet list, numbered list, inline code, link and divider. Its formatting renders in Preview, and the AI editor is told it is working on Markdown.

**History** opens the chapter's Revision Timeline: every saved snapshot and every displaced passage from an AI edit, newest first. Open a row to see the before/after diff with added/removed word counts, copy either side, or restore it. Restoring a snapshot first saves the current text to history, so the restore itself can be undone. **Timeline** at the top of the Chapters page shows the same line for the whole manuscript, with a chapter filter. The Writing board has the same button beside Save.

## Paragraph AI editor
The AI editor on the right is a chat for the open chapter. Click a paragraph block to make it the target. Choose **Critique**, **Humanize**, **De-slop**, **Rephrase**, **Concise**, **Expand**, **Shrink**, **Dramatic**, **Polish** or **Continue**, or type your own request. Each request carries only the target paragraph and the project context, so the model never rewrites the rest of the chapter.

While the answer streams, the target block shows a word diff in place: added words are green and underlined, removed words are red with a strike-through, and the block gets an **Added**, **Edit** or **Delete** badge. **Replace paragraph** swaps only that block and saves the displaced text to **Text Dump**; **Insert after** adds a new block below the target; **Insert paragraph** fills an empty block or starts a new one. **Critique** returns feedback without touching the prose. **Stop** keeps the partial result, and **Hide preview** returns to the editable paragraph. Each chapter keeps its own conversation while the app stays open.

## Chat depth: Simple and Advance
The AI editor opens in **Simple** mode: quick actions and the ask box. Switch to **Advance** to choose a working **Mode** (Plan, Brainstorm, Write or Edit) for your own asks, toggle the enabled Writing **Skills** for this session, and switch the Story Bible entry or planning notes context on and off. The choice of Simple or Advance is remembered. Quick actions keep their own instruction shape.

## Thinking in the AI editor
**Thinking** sits below the quick actions. Turn it on when a long passage needs planning before the draft: the model reasons first and then writes, and the choice is remembered for your next session. Models known not to support reasoning hide the button or show it disabled, following the thinking visibility setting in Settings → Chat. A `?` marks a model whose reasoning support is unverified.

## AI Slop score
A badge beside the canvas tabs shows a local, deterministic 0–100 score for how many AI-slop patterns the draft contains, rated **Low**, **Medium** or **High**. **Preview** lists the matched pattern names, categories and counts, plus a three-part breakdown: slop words (60%), contrast patterns (25%) and slop trigrams (15%), the EQ-Bench Creative Writing weights from [sam-paech/slop-score](https://github.com/sam-paech/slop-score). It flags writing habits, not authorship: one hit is normal, and several patterns in one paragraph are worth a look. Nothing leaves the app to compute it. Regex patterns are adapted from [FeedHive/ai-slop-detector](https://github.com/FeedHive/ai-slop-detector) (MIT), with Indonesian equivalents and humanizer habits added locally.

## De-slop engine
**De-slop** in the Paragraph AI editor rewrites the target paragraph with a two-stage review-then-refactor protocol: diagnose narrative and surface AI tells silently, then rewrite with deletion first, replacement second, and insertion last. **Humanize** adds a shorter anti-slop guard, and the same guard keeps facts, names, numbers, plot beats and dialogue intact. The engine follows [blader/humanizer](https://github.com/blader/humanizer), [Nanako0129/sepia](https://github.com/Nanako0129/sepia) (including its Hemingway voice), [jalaalrd/anti-ai-slop-writing](https://github.com/jalaalrd/anti-ai-slop-writing), [farrashaykar/not-just-x](https://github.com/farrashaykar/not-just-x), [seyedehsanhadi/sloptrim](https://github.com/seyedehsanhadi/sloptrim) and [danjdewhurst/story-skills](https://github.com/danjdewhurst/story-skills) (all MIT).

In **Agent** mode, the **De-slop** toggle beside Web in the composer adds that guard to the Agent system prompt for drafts and revisions, and every assistant reply shows its local slop score as a small badged chip. The switch is remembered on this device and is off by default.

## With the model
Ask for a scene and the model can `create_chapter`, `update_chapter`, `append_to_chapter` and `read_chapter`. Appending is safer than rewriting: it never touches what you already wrote.

Every AI rewrite or manual save also leaves the displaced prose in **Text Dump**, in the sidebar. Preview or copy it, restore it to its old slot, or delete selected entries permanently. Restore asks before overwriting newer text, and the agent can search the bin with `search_text_dump` when you ask it to bring a cut line back.

Agents write to chapters, not to the chat, when the output is long-form. That keeps prose out of the transcript and out of the prompt history.

## Writing sprints
On the Writing board, **Sprint** starts a timed push: choose 10, 15, 25 or 50 minutes and the board shows a countdown plus the words you have added since the start. The timer never locks the editor and never edits a chapter; ending it early is one click. Your chapter is saved exactly as before.

## The bible beside the page
The Writing board's left rail has **Chapters** and **Bible** tabs. The Bible tab searches and filters canon entries, renders an entry as Markdown, edits it in place, inserts a link to the entry at the caret, and sends the open entry to the AI editor as context.

**Import** turns Markdown, TXT, JSON and CSV files into entries in the open book. The preview names the source files, lets you choose a fallback kind and skips titles the book already has before anything is written. **Focus** hides both side panels and the app rail; Esc returns.

## Status and flow
Chapter status feeds [[route:flow]], which turns beats into chapters. Word counts feed [[route:stats]].
