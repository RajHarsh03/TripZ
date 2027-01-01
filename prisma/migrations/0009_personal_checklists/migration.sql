CREATE TABLE item_completions (
  "itemId" uuid NOT NULL REFERENCES checklist_items(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "memberId" uuid NOT NULL REFERENCES trip_members(id) ON DELETE CASCADE ON UPDATE CASCADE,
  PRIMARY KEY ("itemId", "memberId")
);
CREATE INDEX "item_completions_memberId_idx" ON item_completions ("memberId");

-- Credit only the last recorded checker of each previously shared checkmark.
INSERT INTO item_completions ("itemId", "memberId")
SELECT DISTINCT ON (i.id) i.id, a."actorId"
FROM checklist_items i
JOIN checklists l ON l.id = i."listId"
JOIN audit_logs a ON a.target = i.id AND a."tripId" = l."tripId"
WHERE i.done AND i."assigneeId" IS NULL AND a.entity = 'items'
  AND a.action = 'patch' AND a.summary->>'done' = 'true'
ORDER BY i.id, a.created DESC;
