# Structured post-event reports

The Events editor now has an optional **Post-event report** section. It is intended
to replace posting a full event report document, not the existing event
description, registration, attendance, poster, or gallery.

## Council workflow

1. Open Admin → Events and select the event. Complete its existing title, date,
   time, venue, and description fields.
2. Expand **Post-event report**. Fill only the relevant and verified fields.
   The participation numbers are historical figures, not registration capacity.
3. Leave **Publish event report with permission** unchecked and save for a
   private draft. Reopen the event to review it.
4. After the event has ended, confirm the parent event is published, tick the
   report's separate publication checkbox, and save again. The Events page
   shows participation figures and an Event highlights link; the event detail
   shows the full highlights, people, recognition, outcomes and other filled data.
5. Upload approved event photos through the existing Gallery controls, with
   captions and each photo's independent publication permission.

## Examples of valid entries

- Counts: `120`, `~100`, `20–22` or `2–4`. Leave an unknown count blank.
- Objectives, sessions, tools, highlights and outcomes: one item per line.
- Speakers and judges: one person per line, e.g. `Name | Role or affiliation`.
  The role is optional.
- Results: one award per line, e.g. `Winner | Example Team` and
  `Runner-up | Another Team`. Preserve the correct results order.
- Text areas: use concise plain text, not HTML or a pasted full document.
- Only publish approved names, results, photographs and figures. Do not enter
  student roll numbers, personal contact information, private feedback, or
  judging sheets.

Unchecking report publication hides the details without deleting them.
Unpublishing the parent event also hides its report. To remove the report,
clear its fields, uncheck its publication box and save the event. Existing
events without reports have no empty report sections.

## Deployment and backward compatibility

No dependency, new service, environment variable, or SQL migration is needed.
The optional validated report JSON is stored as a string within the existing
event record. The current code remains compatible with old event records.
Existing database backup workflows include the event records.

**Rollback:** older application versions have a strict event schema that does
not recognise the new `report` key. Before switching back to an older version,
back up the database and remove reports via the updated editor (clearing all
fields and unchecking publication), or use a compatible forward fix. Do not
restore an old database over newer event or student data just to remove this
feature. Drafts are also included in encrypted database backups.

The report uses the existing event-edit permissions, signed forms, revision
checks and server validation. It is hidden publicly while in draft or while
the event is unpublished or not yet ended. The hover motion is subtle and
disabled when reduced motion is requested.
