![Obsidian 1.13.0+](https://img.shields.io/badge/Obsidian-1.13.0%2B-8255D9)

<p align="center"><img src="docs/readme/cover.png" alt="Oxill Calendar for Obsidian" width="100%"></p>

English · [Русский](README.ru.md) · [简体中文](README.zh-CN.md)

[Demo](#demo) · [Get started: Beginner](#get-started-beginner) · [Get started: Advanced](#get-started-advanced) · [Support](#support) · [MIT License](https://github.com/oxilldat/oxill-calendar/blob/main/LICENSE)

Display rotating shifts and recurring plans on a calendar, assign day statuses, and open daily, weekly and monthly notes.

## Demo

<p align="center"><img src="docs/readme/demo.gif" alt="Mark a workout day and open its daily note" width="100%"></p>
<p align="center"><em>Mark a workout day and open its daily note</em></p>


## Get started: Beginner

We will use my factory work schedule: five workdays, two days off, with day, night and evening shifts rotating weekly. I also train regularly and want to mark workout days using statuses.

1. Open **Settings → Community plugins → Browse**, search for Oxill Calendar, then choose **Install → Enable**.
2. Open **Settings → Oxill Calendar → Calendar notes → Daily note**. Set **Folder** to `Calendar/Days`. Leave **Default template** empty for this first setup.
3. Open **Schedules** and choose **Create** beside **Add schedule**. Name the schedule `Work`, and set its start date to `2026-12-01`.
4. Configure three periods in this order. Each period lasts one calendar week. Enter `8` for Monday through Friday and `0` for Saturday and Sunday. Choose a different color for each period.

| Period | Monday–Friday | Saturday–Sunday |
| --- | --- | --- |
| Day shift | 8 hours | 0 hours |
| Night shift | 8 hours | 0 hours |
| Evening shift | 8 hours | 0 hours |

<p align="center"><img src="docs/readme/01-schedule-periods-pastel.png" alt="Three periods in the Work schedule" width="100%"></p>

Three periods in the Work schedule


5. Save the schedule. In **Statuses**, choose **Add** beside **New status**, enter `Workout`, and choose its color.
6. Click the calendar icon in Obsidian’s ribbon. Navigate to December 2026 using the month arrows. The week beginning December 1 shows Day shift, the next week shows Night shift, and the cycle continues.
7. Right-click December 8 and select **Workout**. Its colored dot appears under the date. Click the date and confirm creation to open `Calendar/Days/2026-12-08.md`.

The screenshots also include a Personal project schedule: one Project block period, 2 hours on Tuesday and Thursday and 4 hours on Saturday. This splits overlapping days into colored sectors. The daily template also includes the status callout described in the advanced section; it is optional when creating a note.

<p align="center"><img src="docs/readme/02-calendar-status-pastel.png" alt="Assigning Workout from the date menu" width="100%"></p>

Assigning Workout from the date menu

<p align="center"><img src="docs/readme/03-daily-note-pastel.png" alt="December 8 daily note with its assigned status" width="100%"></p>

December 8 daily note with its assigned status

A fresh installation starts without schedules or statuses.

## Get started: Advanced

### Calendar and appearance

Open the calendar using the ribbon icon or **Open calendar** command. Click a date for its daily note, a week number for its weekly note, or the month name for its monthly note. Ctrl-click or Cmd-click opens a note in a split. The context menu also offers note actions, including moving an existing note to the trash.

| Setting | What it does |
| --- | --- |
| Interface language | Select Russian or English for the plugin UI |
| First day of week | Monday or Sunday; also changes weekly-note boundaries and schedule rotation |
| Current-month days only | Hide dates from neighboring months |
| Number color — light theme | Set calendar number color; black by default |
| Number color — dark theme | Set calendar number color; white by default |

Settings are grouped in collapsible sections. **Reveal active note in calendar** navigates the calendar to a recognized periodic note.

### Calendar notes

Each note type has a folder and a searchable Markdown template field. Folder fields suggest existing paths as you type. An empty template field creates a blank note. Missing destination folders are created as needed; the plugin adds no automatic year subfolders.

| Type | Fixed filename format | Example |
| --- | --- | --- |
| Daily | `YYYY-MM-DD` | `2026-12-01.md` |
| Weekly | `YYYY-[W]WW` | `2026-W49.md` |
| Monthly | `YYYY-MM` | `2026-12.md` |

Weekly names use the calendar-year token `YYYY` and ISO week number `WW`. Around New Year, this differs from an ISO week-year filename using `GGGG`. Existing files are not automatically renamed.

- **Confirm note creation:** ask before creating a missing note from the calendar.
- **Note indicator:** mark existing daily notes with a corner, a line above the number, or an underline.
- **Indicator color:** set the color for all three styles.
- **Corner outline:** set the inner black outline from 0.5 to 1.5 px. This setting appears only for the corner style.

Enable **Separate templates by weekday** to choose seven daily templates. An empty weekday field falls back to **Default template**. Templates are applied only when a note is created.

| Template construction | Result |
| --- | --- |
| `{{title}}` | Filename without `.md` |
| `{{date}}` | Note date as `YYYY-MM-DD` |
| `{{date:DD.MM.YYYY}}` | Note date in the specified Moment format |
| `{{time}}` | Current time as `HH:mm` |
| `{{time:HH:mm:ss}}` | Current time with seconds |
| `{{monday:YYYY-MM-DD}}` | Monday’s date within the selected calendar week |

Weekday constructions accept `monday`, `tuesday`, `wednesday`, `thursday`, `friday`, `saturday`, and `sunday`, followed by a date format. Weekly template dates refer to the selected week’s first day; monthly template dates refer to the first day of the month.

### Daily-note connector

The separate **Connectors → Daily notes** category connects an existing note collection. Enable it, select **Daily notes folder**, and enter **Date property**, such as `date`. The folder and its subfolders are searched.

An existing note must have a valid `YYYY-MM-DD` filename or a property such as:

```yaml
---
date: "2026-12-01"
---
```

The property takes priority over the filename. A matching calendar-owned note takes priority over connector results. If several connected files share a date, opening the date selects the first path alphabetically. The connector does not rename files or synchronize Obsidian’s core Daily notes settings.

### Recurring schedules

A schedule contains a name, exact start date, and an ordered list of periods. There is no work/project type selector: create separate schedules for work, exercise, study, or projects. Up to four active schedules can coexist. Each period has a name, color, and hours for each weekday. Zero hours means a day off.

Periods rotate weekly in their listed order and repeat indefinitely. The selected first day of week determines rotation boundaries. If a schedule begins on Wednesday, Monday and Tuesday before that date are excluded; the first period covers the rest of that week, and the next period starts at the next week boundary. There is no separately configurable repeat interval or schedule-group system.

**Appearance** switches between colored day outlines and full fills. Overlapping schedules share the day as colored sectors. Hover over a day to see period names and hours.

Right-click a date to choose a schedule and one of its periods, disable that schedule for the day, or return to automatic rotation. Range actions apply a chosen period or disable a schedule from one date through another, inclusive. A selected period keeps its weekday hours, so zero-hour days remain days off. Returning to automatic removes the override; it does not restart the cycle.

Archive a schedule to stop its future display while keeping history through its archive date. Restore it to resume the same cycle, provided fewer than four schedules are active. Only archived schedules can be deleted. Deleting a schedule removes its calendar display, including historical days.

### Statuses and tasks in notes

Create any number of status definitions, each with a name and color. A date can carry at most three statuses. Assign them from its context menu. **Dot appearance** toggles the black outline around calendar dots.

Under **Bulk actions**, assign a status between two dates with an interval in days: `1` means every day, `2` means every other day. Dates that already have three other statuses are skipped. Removal can clear all assignments or only an inclusive date range; status definitions and colors remain available.

Enable **Statuses in daily notes**, then add this to a daily template or a dated daily note:

```markdown
> [!oxill-statuses]- Statuses
```

The minus sign starts the callout collapsed. Use the copy button beside **Status callout** to copy the construction. Without this callout, no status tasks appear.

In Reading View and rendered Live Preview, the callout lists all configured statuses. Checked means assigned to that date. Clicking a checkbox updates the calendar and respects the three-status limit. The note must be recognized in the configured daily folder or through the connector. The callout uses native Obsidian styling and does not write tasks into Markdown.

These virtual tasks are not ordinary Markdown tasks and are not indexed as such by Dataview. No dedicated Dataview integration or public plugin API is provided.

### Work periods

Enable **Work periods → Enable timer**, then open the timer ribbon icon or **Open work periods** command. The sidebar has **Start** and **Start without timer** actions. Up to two timers can run independently. You can describe a result while the timer is running.

During work, the blue counter displays accumulated work time. During a pause, the red counter displays accumulated pause time. Stopping moves a period to **Awaiting report**. Enter a description and choose **Save** to append its report to the daily note for the session’s start date. This explicit action writes a Work periods section to that note and creates the daily note if necessary.

**Start without timer** creates a report entry immediately and uses **Untimed report template**. Its default output is `- {{description}}`. **Report template** controls timed sessions. Both fields select Markdown files, offer file suggestions, and have a `+` button to create a basic template in the vault root. The information button explains template variables.

| Variable | Value |
| --- | --- |
| `{{date}}` | Session start date |
| `{{start}}`, `{{end}}` | Start and end time as `HH:mm` |
| `{{duration}}` | Work plus pauses |
| `{{workDuration}}` | Work excluding pauses |
| `{{pauseDuration}}` | Accumulated pause time |
| `{{description}}` | Entered result |

Date and time variables accept formats, for example `{{date:DD.MM.YYYY}}` or `{{start:HH:mm:ss}}`. Durations are reported in whole minutes. Timers are restored paused after a restart; the current implementation includes elapsed time up to reopening before pausing them. Disabling tracking pauses active timers. Deleting an unsaved period removes its draft, not a previously saved report.

### Storage, compatibility and limits

Settings, schedules, date overrides, status assignments, and unsaved work periods are stored in `.obsidian/plugins/oxill-calendar/data.json`. Created notes and templates are Markdown files. Back up both the plugin data and relevant notes when moving a vault.

The manifest supports desktop and mobile, with Obsidian 1.13.0 or later. The UI currently has Russian and English translations; this Chinese README does not imply a Chinese UI. The plugin works locally without telemetry or external account requirements. It is based on Liam Cain’s Calendar; attribution is retained in [FORK.md](https://github.com/oxilldat/oxill-calendar/blob/main/FORK.md).

## Support

- [GitHub Issues](https://github.com/oxilldat/oxill-calendar/issues) — report a bug or suggest a feature.
- [Telegram](https://t.me/oxilldat) — news and updates.
- [Boosty](https://boosty.to/oxilldat) — support development.
- [YouTube](https://www.youtube.com/@oxilldat) — videos.
