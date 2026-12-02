-- One room per plan (owner 2026-12-02): every "ชวนไป" plan talks in its own room (plan~<id>) from the start, so the room
-- never moves when a third person joins. Chatting there needs no follow. Someone who answers through a forwarded link,
-- without being asked in the app, waits until the host lets them in: their state is 'waiting' (sees the plan, not the
-- room). The two notices: 'plan_ask' tells the host someone wants to come, 'plan_in' tells them the host let them in.
alter table app.friend_plan_members drop constraint friend_plan_members_state_check;
alter table app.friend_plan_members
  add constraint friend_plan_members_state_check check (state in ('invited', 'waiting', 'going'));

alter table app.notifications drop constraint notifications_type_check;
alter table app.notifications
  add constraint notifications_type_check check (type in ('follow', 'like', 'comment', 'reply', 'comment_like', 'tagged', 'challenge', 'evidence', 'match', 'seat', 'question', 'answer', 'approved', 'rejected', 'joined', 'draw_won', 'draw_result', 'tee_changed', 'trip_cancelled', 'invite', 'invite_yes', 'friend_going', 'plan_soon', 'plan_after', 'plan_together', 'invite_no', 'follow_along', 'cheer', 'trip_like', 'trip_comment', 'trip_day', 'trip_ended', 'plan_ask', 'plan_in'));
