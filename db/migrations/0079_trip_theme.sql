-- Visual storytelling theme for the trip player and share exports: classic, film or magazine.
-- Read via select t.* so a server before this migration still renders every trip in classic; only saving a theme needs it.
alter table app.trips add column if not exists theme text not null default 'classic' check (theme in ('classic', 'film', 'magazine'));
