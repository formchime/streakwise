# Streakwise

![A free Streakwise heatmap: 21-day streak, this week 2/7, best streak and days done in 2026](shots/31_free_yearly_heatmap_0.3.0.png)

*Streakwise 0.3.0 (free), rendered in Obsidian with demo data.*

Turn the habits already in your daily notes into a yearly heatmap with your current streak, with no new note format to learn. A habit can be a frontmatter property (`exercise: 30 min`, `reading: true`), and, when you turn the source on, a checked task (`- [x] run`), an inline field (`run:: true`, `habit:: 30`), or a tag (`#habit/run`). **Free:** a yearly heatmap and daily streak for one habit per block, this week at a glance, last-30-days completion and total active days, property suggestions from your notes, those extra sources, hover or focus a day for its date and streak, **Check in today** on the heatmap, and click a day to open its note; it works offline. **Pro** (US$12 once, plus tax where applicable; no subscription) adds flexible streaks (weekly goal, weekdays only or rest days, freezes, minimum amount), month, week, quarter and year-to-date views, several habits in one block, PNG export, and CSV export.

**[Product page and screenshots](https://formchime.com/streakwise/)** · **[Buy Streakwise Pro – US$12 once](https://formchime.com/streakwise/#pro)** · Install free: Settings → Community plugins → Browse → "Streakwise"

![Typing "exercise: 45 min" in today's daily note adds a cell to the heatmap](shots/free_heatmap_updates.gif)

## Features

- Yearly heatmap of one habit per block, with current streak, longest streak, days done, last-30-days completion and total active days.
- **Check in today** on the heatmap (or the command **Check in today**) writes the habit into today's daily note. Amount habits ask for today's number. Undo writes `false`.
- Hover or focus a day to see the date, whether it was done, and the streak around that day. Click still opens the note.
- Optional habit sources, off until you turn them on: checked tasks, inline fields (`key:: value`), and `#habit/name` tags. Frontmatter is always read. The same habit on the same day counts once.
- Several blocks in one note, each with its own habit and colours.
- Follows your theme: the default "Accent" colours use your theme's accent colour; 4 fixed palettes (green, blue, purple, orange) are also available. Higher values get darker in light themes and brighter in dark themes, so levels can be read by lightness, not hue alone.
- Works in narrow panes: the grid scrolls to today, and the title and streak line wrap.
- The free features work fully offline (see Network use disclosure for Pro).

**Streakwise Pro (one-time purchase, includes all future updates, US$12 plus tax where applicable):**
- Flexible streaks: a weekly goal (`goal: 3/week`), weekdays only or your own rest days (`days: weekdays`, `rest: sun`), freezes (`freezes: 2/month`) and a minimum amount (`min: 30`). In the free version, the block's ⋯ menu → **Preview a flexible streak** shows what your streak would be under each rule.
- Month and week views: see this week at a glance without scrolling a whole year. Quarter and year-to-date views too.
- Several habits in one block: exercise, reading and sleep side by side.
- PNG export: drop your year into a review note or share it (generated locally, no upload).
- CSV export: a spreadsheet of every recorded day (`date, habit, value, done`) plus a short Markdown summary of streaks and the last 30 days. Saved in the vault, no upload.

Pro checks your license online at most once a day (or on every startup while a stored key isn't unlocking Pro) and works offline for up to 7 days. Use it on up to 5 devices; full refund within 14 days.

![Streakwise Pro month view with several habits in one block (demo data)](shots/30_pro_month_multi.png)

![Three free heatmap blocks in one note](shots/26_free_multiple_blocks.png)

## Usage

Add `exercise: true`, `reading: 30 min`, `meditate: yes` (any property name) to daily notes, then:

````markdown
```streakwise
habits: exercise
view: year
```
````

| Option | Values | Default |
|---|---|---|
| `habits` | one habit name (case-insensitive); several, comma-separated: Pro | default habit from settings |
| `view` | `year` (`ytd`, `quarter`, `month`, `week`: Pro) | `year` |
| `date` / `year` | `YYYY-MM-DD` / `YYYY`, which year to show | today |
| `colors` | `accent`, `green`, `blue`, `purple`, `orange` | from settings (`accent`) |
| `max` | value shown in the darkest colour | largest value in range |
| `title` | any text | none |
| `weekstart` | `monday`, `sunday` | from settings |

Values:
- `true/yes/done/x/✅` = done; `false/no/skip` or empty = not done.
- Numbers are amounts, also with units (`30 min`, `1.5h`). Zero or negative numbers (`-5`) count as not done.
- Comma: a comma followed by exactly three digits is a thousands separator (`1,000` = 1000, `12,500 steps` = 12500); any other comma is a decimal comma (`1,5` = 1.5, `1,50` = 1.5, `1,0000` = 1). To avoid ambiguity, write decimals with a dot (`1.50`).
- A missing daily note or property is shown faded as "no entry".

**Other ways to record a habit.** Frontmatter is always read. In **Settings → Streakwise → Habit sources** you can also turn on:

- **Task checkboxes.** `- [x] run` counts as done for the habit `run`. `- [ ] run` does not count (it is not a miss and it is not added to a number). `x` and `X` are the only checked marks. A task whose whole text is struck through (`- [x] ~~walk~~`) does not count. Trailing punctuation is ignored (`- [x] run.`), and a task that is only a wikilink uses the note name (`- [x] [[Run]]` is `run`).
- **Inline fields.** `habit:: 30` or `run:: true` in the note body. Numbers, units, and yes/no words work the same way as frontmatter (`run:: 30 min`, `steps:: 1,000`). An unbracketed field is one per line, and the key is everything before `::`, the same way Dataview reads a full-line field: `morning run:: 5` is the habit `morning run`, not `run`. A field in the middle of a sentence, or a key with spaces, uses brackets: `(run:: 5)` or `[morning run:: 5]`.
- **Tags.** `#habit/run` in a daily note counts as done for `run`. A tag on its own, such as `#run`, does not, unless you map it.

Each source is off until you turn it on, so an existing vault does not change. The habit name matches the task text, the inline key, or the name after `#habit/`, ignoring case. To use a different label, add a mapping, one per line:

```
checkbox | morning run | run
inline | distance | run
tag | exercise | run
```

When the same habit is recorded in more than one place on the same day, it counts **once**. The first value wins: frontmatter, then an inline field, then a checked task, then a tag. A frontmatter `run: 30` plus `- [x] run` stays 30. These sources are part of the free plugin. They do not add views, extra habits per block, or PNG export.

**Where daily notes are found:** Streakwise follows the folder and date format of the Periodic Notes plugin (daily notes) if enabled, otherwise the core Daily notes plugin, otherwise the folder/format in Streakwise settings. You can force the custom location in settings.

Only notes **inside the daily-notes folder or its subfolders** are counted. A note matches if its path relative to that folder (for formats like `YYYY/MM/YYYY-MM-DD`) or its file name (for notes archived in subfolders, e.g. `Daily/2026/2026-10-17.md`) matches the date format. Notes outside the folder (e.g. `Archive/2026-10-17.md` when the folder is `Daily`) are ignored. If no daily notes are found, the note shows one hint card with the folder and format it looked for and a button that opens Streakwise settings. If two notes still map to the same day (e.g. format `YYYY-M-D` with both `2026-10-7.md` and `2026-10-07.md`), the one with the **shortest path** is used (ties: alphabetical), and blocks whose date range includes that day show which note was ignored.

The command **Insert heatmap block** adds a starter block. The command **Check in today** marks the default habit done for today (or asks which habit if none is set). The command **Upgrade to Pro or enter license key** opens settings on the Pro license section; it is hidden when Pro is already active.

On a free year heatmap, **Year**, **Month** and **Week** sit under the grid. **Year** is the view you have. **Month** and **Week** are marked **Pro**; selecting one explains that view and does not change the block. **See Streakwise Pro** opens settings. **Product page** opens https://formchime.com/streakwise/ and the bundle sentence opens https://formchime.com/obsidian-bundle/. Nothing from the vault is sent.

If a block asks for a Pro view (`month`, `week`, `quarter`, `ytd`) or several habits, the free year view of the first habit still renders, with a card that says what was left out. Flexible-streak lines still preview the rule from your own notes and keep the free daily streak on the grid.

## Payment disclosure

- **Optional payments.** The yearly heatmap is free and complete. Streakwise Pro is an optional one-time upgrade.
- **One-time purchase, includes all future updates.** No subscription, and your key doesn't expire. Pro checks the key with Polar at most once a day when you're online (or on every startup while a stored key isn't unlocking Pro) and keeps working for up to **7 days offline**.
- Streakwise Pro costs **US$12 (plus VAT/sales tax where applicable, calculated and shown at checkout)** and is sold through **Polar** (https://polar.sh), which acts as the merchant of record and handles payment, tax and invoices. Polar emails you a license key. Obsidian does not sell or handle this payment.
- Or choose the [Obsidian Pro Bundle](https://formchime.com/obsidian-bundle/) (6 plugins, US$39 once), which includes Streakwise Pro.
- No account is required to use the plugin. The **Buy Pro** button opens https://formchime.com/api/checkout?product=streakwise-pro, which redirects to a Polar checkout; checkout creates a customer record with Polar (email).
- A key can be active on **5 devices**. A new device does not activate by itself: paste the key in Settings → Streakwise → Pro license and press **Activate**. Need a 6th device? Deactivate an old one in the Polar customer portal (https://polar.sh/formchime/portal), then press **Activate** on the new device. A device released in the portal locks Pro at its next online check and is **not** re-activated automatically; press **Activate** there if you want it back. Pressing **Remove** in Streakwise also releases that device's slot (if the release can't reach Polar, the key is still removed locally and you can release the slot in the portal).
- **Refunds:** Full refund within 14 days, just email support@formchime.com (or reply to your Polar receipt email). After a refund the license key is revoked and Pro features lock again; the free yearly heatmap keeps working.
- When a missed day reset a free daily streak and your own notes show that 2 freezes a month would keep it at least 3 days longer, one line under that heatmap says so, with **See Streakwise Pro** (opens settings on the Pro license section), a **Product page** link, and a close button. Once closed it never comes back. It is calculated on your device; nothing is sent.
- At a current streak of 7, 30, 100 or 365 days, one line names a Pro benefit for that streak, with **See Streakwise Pro**, a **Product page** link (https://formchime.com/streakwise/) and a close button. Closing it hides milestone lines for 14 days, and that milestone does not return. It is calculated on your device; nothing is sent. Checkout is not opened from the note.
- The Pro settings row offers the bundle as a clear alternative: Or choose the [Obsidian Pro Bundle](https://formchime.com/obsidian-bundle/) (6 plugins, US$39 once), which includes Streakwise Pro. It also links to the product page. Both are plain text in the plugin; nothing is loaded from the internet. **Buy Pro – US$12** still opens checkout only after the region check and the consent checkbox.
- Not available in Japan. If you're charged from Japan, we refund in full and revoke the key; you can also email support@formchime.com. The free features work everywhere.

## Network use disclosure

- **No network requests are made unless you open the Pro settings panel or enter a license key.** All heatmap, streak, check-in, PNG export and CSV export features run locally. Clicking **Product page** or the bundle sentence opens that page in your browser (https://formchime.com/streakwise/ or https://formchime.com/obsidian-bundle/). The plugin does not fetch those pages, and nothing from the vault is sent.
- When you open **Settings → Streakwise → Pro license** without an active Pro key, Streakwise sends one `GET https://formchime.com/api/region` request to check whether Pro can be sold in your region (nothing else is sent). This request sends your IP address to formchime.com, which reads only the country Cloudflare derives from it. formchime.com does not store your IP; Cloudflare's request logs may include it for up to 7 days. When you press Buy Pro, formchime.com passes your IP to Polar to create the checkout (tax and fraud checks), and records your two-letter country code (from Cloudflare) and the product name in that Polar checkout's metadata; formchime.com itself does not keep them. formchime.com privacy policy: https://formchime.com/streakwise/privacy. If the answer is "blocked", the Buy Pro button is hidden. If the request fails, times out (10 seconds) or returns an unexpected answer, the Buy Pro button is also hidden and the panel says "Couldn't check your region. Reopen settings later to try again." Checkout itself is also blocked if your region can't be determined.
- With a key, when you press **Activate** or **Remove**, then at most **once a day** on startup (or on every startup while a stored key is not currently unlocking Pro, so Pro comes back as soon as you're online), Streakwise contacts Polar:
  - `POST https://api.polar.sh/v1/customer-portal/license-keys/activate` — reserves one of the key's 5 device slots (sends the key, our public Polar organization ID and a device label such as "Obsidian – macOS – a1b2": app, platform and a random 4-character device code, shown in settings as "This device", so you can tell devices apart in the portal; no vault name, user name or host name).
  - `POST https://api.polar.sh/v1/customer-portal/license-keys/deactivate` — only when you press **Remove**; releases this device's slot (sends the key, organization ID and activation ID).
  - `POST https://api.polar.sh/v1/customer-portal/license-keys/validate` — confirms the key (sends the key, organization ID and activation ID).
- Nothing from your vault is sent: no note content, file names or habit data.
- Offline: after a successful check, Pro stays unlocked for **7 days** without internet.
- No telemetry, analytics or ads. Polar privacy policy: https://polar.sh/legal/privacy

## Data storage

- Settings and the cached license result are stored in `.obsidian/plugins/streakwise/data.json` in your vault.
- **License key:** on Obsidian 1.11.4+ it is stored in Obsidian's **Keychain** (Settings → Keychain, ID `streakwise-license-key`), not in vault files, so it is not synced or committed with your notes. Encryption comes from the operating system's secret store; if none is available (e.g. some Linux setups), Obsidian keeps Keychain secrets unencrypted (on Linux without a keyring/secret service, the key ends up in plain text in Obsidian's own profile storage). On Obsidian versions before 1.11.4 the key is stored in plain text in `data.json`, so it travels with your vault if you sync it or keep it in git; the settings tab warns about this, and we recommend updating Obsidian. Keys saved by earlier builds are migrated automatically.
- The random device code is kept in Obsidian's local storage on this device (not in `data.json`), so each device keeps its own code even if your vault syncs.
- Exported PNGs, CSV files and summaries go to the folder set in settings (default `Streakwise exports/`).
- No files outside your vault are read or written (besides Obsidian's own Keychain).

## Known limits

- Task checkboxes, inline fields, and tags are off until you turn them on. An unchecked task never counts as done.
- Fenced code is ignored, including when the fence is inside a blockquote. An indented code block (4 spaces or a tab, and not a nested list item) is ignored. Text inside an HTML comment is ignored.
- A yes/no inline value has to be the whole value, or the first word of it (`run:: true`, or `run:: true today`).
- The 7-day offline period uses your device clock; setting the clock back can extend it.

## Development

This branch builds the paid version (`FREE_BUILD=false`); see Network use disclosure. The free v0.1.x build strips the license code (`FREE_BUILD=true`), and `npm test` checks that.

```bash
npm install
npm run build   # type-check + bundle to main.js
npm test        # unit tests (dates, values, streaks, settings validation, colour contrast, licensing with mocked HTTP)
                # + a check that a FREE_BUILD=true bundle contains no license or network code
npm run lint
```

## Support

Bugs and questions: open an issue at https://github.com/formchime/streakwise/issues. Billing and refunds: support@formchime.com.

## Clean-room statement

Written from scratch.

## License

MIT © 2026 FormChime

## Other FormChime plugins

Step by step, with screenshots: [How to track a daily writing streak in Obsidian](https://formchime.com/obsidian-writing-streak/).

Other plugins from FormChime, each with a free version:

- [Importwise](https://formchime.com/importwise/): imports Word `.docx` files (including Google Docs downloads) as clean Markdown notes. [Guide](https://formchime.com/import-word-to-obsidian/)
- [Docxwise](https://formchime.com/docxwise/): exports an Obsidian note, a folder or linked notes to a clean `.docx` file. [Guide](https://formchime.com/obsidian-to-word/)
- [Passagewise](https://formchime.com/passagewise/): imports Kindle, Kobo, KOReader and Moon+ Reader highlights into one note per book. [Guide](https://formchime.com/kobo-highlights-to-obsidian/)
- [Binderwise](https://formchime.com/binderwise/): imports a Scrivener 3 or 2 zip backup as folders and notes in binder order. [Guide](https://formchime.com/scrivener-to-obsidian/)
- [Sheetwise](https://formchime.com/sheetwise/): imports an Excel or CSV file as a Markdown table and exports a Markdown table to `.xlsx`. [Guide](https://formchime.com/excel-to-obsidian/)
- [Mapwise](https://formchime.com/mapwise/): shows a note as a mind map built from its headings and lists. [Guide](https://formchime.com/obsidian-mind-map/)

Or choose the [Obsidian Pro Bundle](https://formchime.com/obsidian-bundle/) (6 plugins, US$39 once), which includes Streakwise Pro. Bought separately, the six Pro licenses are US$76.

See how all seven plugins fit together in order (01–07): [FormChime Obsidian Workflow](https://formchime.com/obsidian-workflow/).
