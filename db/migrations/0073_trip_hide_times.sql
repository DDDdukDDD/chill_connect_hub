-- Hide the time of day on a memory (owner 2026-11-29): showing when someone was where can be unsafe. Readers then get
-- only the day of each photo (the server sends 00:00); the author still sees the times in the editor. Read as t.* so a
-- server without this column shows times as before; only saving the choice needs it.
alter table app.trips add column hide_times boolean not null default false;
