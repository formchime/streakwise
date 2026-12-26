# Changelog

## 0.5.2

- The Get Pro row in settings, and the bundle links shown with it, now offer the Obsidian Pro Bundle as a clear alternative: six Pro licenses, including Streakwise Pro, US$39 once. Buying Streakwise Pro on its own stays US$12. The README Pro section says the same.


## 0.5.1

- The Pro settings row, the streak-save line and the milestone lines now describe the Obsidian Pro bundle as all six Pro licenses (Importwise, Binderwise, Sheetwise, Passagewise, Streakwise and Docxwise): US$39 once instead of US$76 (save US$37). The sentence is still static text with a link to https://formchime.com/obsidian-bundle/; nothing is loaded from the internet. Pro price is unchanged.

## 0.5.0

- **Check in today** on the heatmap, in the block menu, and as a command. It writes the habit into today's daily-note frontmatter and creates the note if needed. Amount habits ask for today's number. Undo writes `false`.
- Hover or focus a day for the date, habit status, and streak around that day. Days are keyboard-focusable; Enter or Space still opens the note.
- The summary adds last-30-days completion and total active days, next to the current streak, best streak and days done.
- Pro adds CSV export: every recorded day as `date, habit, value, done`, plus a short Markdown summary. Saved in the vault with PNG export. Free features stay free. Price is unchanged (US$12 once).

## 0.4.5

- A free heatmap keeps its year view when the block asks for a Pro view or several habits. A card names what Pro adds (US$12 once) and links to the product page and the four-plugin bundle. The free year view of one habit still renders.
- On a free year heatmap, Year, Month and Week sit under the grid. Month and Week open a short preview; they do not change the block. See Streakwise Pro still opens settings.
- At a 7, 30, 100 or 365 day streak, one line names a concrete Pro benefit, with See Streakwise Pro, a product page link, and a close button. Closing it hides later milestone lines for 14 days, and that milestone does not come back. The missed-day freeze line also links to the product page. Calculated on this device; nothing is sent.
- The quiet Pro line under shorter streaks now says what Pro adds (month view, 2 freezes a month, PNG export). It stays hidden once a milestone line has been reached, so closing a milestone does not reveal it.
- Settings → Pro license links the product page next to the bundle sentence. Buy Pro is unchanged: US$12 once, after the region check and the consent checkbox.

## 0.4.4

- License activation and validation requests now send the `Polar-Version: 2026-10` header, so they keep using the current Polar API version after Polar switches unversioned requests to 2027-01 on January 11, 2027. No change to license behavior.

## 0.4.3

- When a missed day reset a free daily streak, and your own notes show that 2 freezes a month (a Pro rule) would have kept a streak at least 3 days longer, one line under that heatmap says so with See Streakwise Pro. It replaces the general Pro line there, has a close button, and never comes back once closed. Calculated on your device; nothing is sent.

## 0.4.2

- See Streakwise Pro, the flexible-streak preview, and Export as PNG (Pro) open settings on the Pro license section.
- After Buy Pro opens checkout, the Pro row explains that Polar emails the license key and where to paste it. The note is not saved.
- The Pro settings row mentions the four-plugin bundle (US$39) as plain text with a link to formchime.com. Nothing is loaded from the internet.

## 0.4.1

- An unclosed fence inside a blockquote ends when the quote ends. A closing fence must be at least as long as the one that opened it. An unclosed HTML comment hides only the rest of its line.

## 0.4.0

- Habits can be read from checked tasks (`- [x] run`), inline fields (`habit:: 30`, `run:: true`), and tags (`#habit/run`). Each source has its own setting and stays off until you turn it on. Frontmatter is always read.
- Map a task, an inline key, or a tag onto a habit name (`checkbox | morning run | run`).
- The same habit on the same day counts once. Frontmatter wins, then an inline field, then a checked task, then a tag. An unchecked task does not count as done.
- These sources are part of the free plugin. Pro is unchanged: flexible streaks, more views, several habits in one block, and PNG export.
- Indented code, HTML comments, and code fences are not habits. A fence indented under a list item is still a fence, and an unclosed one ends when that list item ends. A top-level unclosed fence runs to the end of the note. A fully struck-through task does not count. An unbracketed inline key keeps its spaces (`morning run:: 5` is `morning run`). Trailing punctuation and a task that is only a wikilink still match the habit name.
