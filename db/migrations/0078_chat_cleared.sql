-- Deleting a chat from one's own list (owner 2026-12-02): the member no longer sees what was said up to this time, and
-- the room leaves their list until someone writes again. The messages stay for the others in the room, as in LINE.
alter table app.chat_room_members add column cleared_at timestamptz;
