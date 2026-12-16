# Changelog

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
