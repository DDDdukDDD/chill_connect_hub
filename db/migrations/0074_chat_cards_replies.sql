-- Friend chat (docs/FRIEND_CHAT_PLAN.md, owner 2026-12-01): a message can carry a card (a "ชวนไป" plan, a ตี้ or a place,
-- sent from the chat or from "ชวนไป") and can answer an earlier message in its room, like LINE's reply. The body stays
-- required: a card's body is its one-line summary, which the chat list and phone notices show.
alter table app.chat_messages
  add column card jsonb check (card is null or jsonb_typeof(card) = 'object'),
  add column reply_to uuid references app.chat_messages (id) on delete set null;
create index chat_messages_reply_to_idx on app.chat_messages (reply_to) where reply_to is not null;
