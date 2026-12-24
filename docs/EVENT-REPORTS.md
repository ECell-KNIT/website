# Flexible post-event reports

An event's optional report is independent of registration and its existing
title, dates, venue, description, poster and gallery.

## Council workflow

1. Open Admin → Events and create or edit an event. For historical events,
   choose no registration when registration is not needed.
2. Expand Post-event report. New reports start with three suggestions:
   Overview, Participants, and Highlights.
3. Rename any section, choose Text, Bullet points or Statistic, and enter its
   content. Use **+ Add section** for custom topics (e.g. Winners, Judges,
   Sessions). Use the up/down arrows to control the public order and Remove
   section to delete any section, including a default. Removing a section
   containing content asks for confirmation. Changes apply when saved.
4. Uncheck report publication and save to keep a private draft. After the event
   has ended, publish the parent event and tick the report's separate permission
   checkbox to show the report. Empty sections are not displayed publicly.
5. Upload approved photos through the existing Gallery controls.

Bullet points use one item per line; a statistic is a short single-line value
(e.g. 120, 20–22 or 3 awards). Only publish approved names, results, photos and
figures. Do not include private contact information, roll numbers or judging sheets.

Unchecking publication hides the report. Remove all sections and uncheck
publication if no report is wanted; the empty layout remains empty when reopened.

## Compatibility and operations

No dependency, database migration, environment variable or service is needed.
Reports still live inside the existing event record. Older structured reports
remain valid and render as before until edited. On opening an older report in
the admin editor, its populated fields become editable sections without
modifying the database. When saved, they use the new versioned format.
Encrypted backups include drafts and published reports. An older application
cannot validate the new format; back up before any rollback and use a compatible
forward fix rather than restoring an old database over newer data.

The report uses existing event-edit permissions, signed forms, revision checks
and server-side validation. The public report remains hidden while a draft or
while the event is unpublished or has not ended. Subtle hover effects respect
the reduced-motion preference.
