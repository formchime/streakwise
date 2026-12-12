# Changelog

## 0.4.0

- Habits can be read from checked tasks (`- [x] run`), inline fields (`habit:: 30`, `run:: true`), and tags (`#habit/run`). Each source has its own setting and stays off until you turn it on. Frontmatter is always read.
- Map a task, an inline key, or a tag onto a habit name (`checkbox | morning run | run`).
- The same habit on the same day counts once. Frontmatter wins, then an inline field, then a checked task, then a tag. An unchecked task does not count as done.
- These sources are part of the free plugin. Pro is unchanged: flexible streaks, more views, several habits in one block, and PNG export.
