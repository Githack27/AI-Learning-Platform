ALTER TABLE coding_challenges
  DROP CONSTRAINT coding_challenges_user_id_starts_at_level_key,
  ADD CONSTRAINT coding_weekly_family UNIQUE (user_id, starts_at, family);

-- Let the weekly worker fill running sets in place, keeping their original deadline.
UPDATE coding_schedules s SET available_at = now()
WHERE s.published AND s.next_due > now() AND (
  SELECT count(*) FROM coding_challenges c WHERE c.user_id = s.user_id AND c.ends_at = s.next_due
) < 10;
