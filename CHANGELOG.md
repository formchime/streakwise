# Changelog

## 0.4.1

- An unclosed fence inside a blockquote ends when the quote ends. A closing fence must be at least as long as the one that opened it. An unclosed HTML comment hides only the rest of its line.

## 0.4.0

- Habits can be read from checked tasks (`- [x] run`), inline fields (`habit:: 30`, `run:: true`), and tags (`#habit/run`). Each source has its own setting and stays off until you turn it on. Frontmatter is always read.
- Map a task, an inline key, or a tag onto a habit name (`checkbox | morning run | run`).
- The same habit on the same day counts once. Frontmatter wins, then an inline field, then a checked task, then a tag. An unchecked task does not count as done.
- These sources are part of the free plugin. Pro is unchanged: flexible streaks, more views, several habits in one block, and PNG export.
- Indented code, HTML comments, and code fences are not habits. A fence indented under a list item is still a fence, and an unclosed one ends when that list item ends. A top-level unclosed fence runs to the end of the note. A fully struck-through task does not count. An unbracketed inline key keeps its spaces (`morning run:: 5` is `morning run`). Trailing punctuation and a task that is only a wikilink still match the habit name.
