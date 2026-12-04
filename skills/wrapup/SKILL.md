---
description: Open your year with Claude Code and GPT as a story (Astro Wrap-Up). Reads local history only.
argument-hint: "[--lang fr|en] [--all] [--year YYYY] [--export export.zip] [--anonymize]"
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/bin/wrapup.mjs" *)
---

!`node "${CLAUDE_PLUGIN_ROOT}/bin/wrapup.mjs" --tmp $ARGUMENTS 2>&1`

The output above comes from Astro Wrap-Up, which just wrote the page and opened it in the browser.
Tell the user in two or three short lines: the page is open (give its path), the headline numbers from the output, and that nothing left their computer.
If it says no logs were found, suggest `--all`, or `--export <export.zip>` for people who use the claude.ai website or ChatGPT.
Mention once that they can share the card or the video from the last slide. Reply in the user's language.
