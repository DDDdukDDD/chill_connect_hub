-- Photos in a chat (friend chat round 2, owner 2026-12-01): up to four photos per message, uploaded to the 'chat' folder
-- by /api/upload. The body stays required: a message of photos only keeps the line "ส่งรูป" for the chat list and phone
-- notices. The files go when the message is withdrawn, removed by staff, or its author deletes the account.
alter table app.chat_messages
  add column images text[] check (images is null or cardinality(images) between 1 and 4);
