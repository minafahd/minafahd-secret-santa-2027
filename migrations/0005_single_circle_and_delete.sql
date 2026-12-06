-- A participant can belong to only one active circle across both test and official circles.
-- Existing memberships are preserved; administrators can remove legacy test circles from the dashboard.
CREATE TRIGGER IF NOT EXISTS prevent_participant_in_multiple_circles
BEFORE INSERT ON circle_members
WHEN EXISTS (
  SELECT 1
  FROM circle_members cm
  JOIN circles c ON c.id = cm.circle_id AND c.event_id = cm.event_id
  WHERE cm.event_id = NEW.event_id
    AND cm.uid = NEW.uid
    AND cm.circle_id <> NEW.circle_id
    AND c.status <> 'cancelled'
)
BEGIN
  SELECT RAISE(ABORT, 'PARTICIPANT_ALREADY_IN_CIRCLE');
END;
