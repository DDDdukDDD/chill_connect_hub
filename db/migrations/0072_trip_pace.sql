-- How fast the story plays (owner 2026-11-28): fast, normal or slow photos. Read as t.* so a server without this
-- column still shows every trip at the normal pace; only saving a pace needs it.
alter table app.trips add column pace text not null default 'normal' check (pace in ('fast', 'normal', 'slow'));
