BEGIN;
ALTER TABLE "trips" ADD COLUMN "autoManagePayments" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "trips" ADD COLUMN "groupedExpenseIds" UUID[] NOT NULL DEFAULT '{}',
  ADD COLUMN "groupedPaymentIds" UUID[] NOT NULL DEFAULT '{}';
-- Keep previous group settlements intact without changing immutable history.
UPDATE "trips" t SET
  "groupedExpenseIds" = ARRAY(SELECT id FROM expenses WHERE "tripId" = t.id AND status = 'locked'),
  "groupedPaymentIds" = ARRAY(SELECT id FROM settlements WHERE "tripId" = t.id AND state = 'Confirmed')
WHERE EXISTS (SELECT 1 FROM settlements WHERE "tripId" = t.id AND state = 'Confirmed');
-- Keep in-flight transfers confirmable under their original rules.
UPDATE "trips" t SET "autoManagePayments" = true
  WHERE EXISTS (SELECT 1 FROM "settlements" s WHERE s."tripId" = t.id AND s.state = 'Pending');
COMMIT;
