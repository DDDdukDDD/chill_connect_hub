-- Members can report a memory (ความทรงจำ, app.trips) and a comment under it (App Review guideline 1.2, BE-519):
-- 'trip' with the trip's id, 'trip_comment' with "tripId/commentId".
alter table app.content_reports drop constraint content_reports_target_type_check;
alter table app.content_reports
  add constraint content_reports_target_type_check check (target_type in ('moment', 'comment', 'story', 'member', 'community', 'fair', 'spot', 'review', 'chat_message', 'question', 'trip', 'trip_comment'));
