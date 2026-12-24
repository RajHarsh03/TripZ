CREATE UNIQUE INDEX single_owner ON trip_members ("tripId") WHERE role='Owner' AND status='active';
CREATE UNIQUE INDEX one_pending_invite ON trip_invites ("tripId", email) WHERE status='pending';
ALTER TABLE trips ADD CHECK ("start"<="end" AND budget>=0 AND currency='INR' AND status IN ('active','archived','deleted'));
ALTER TABLE trip_members ADD CHECK (role IN ('Owner','Editor','Viewer'));
ALTER TABLE trip_invites ADD CHECK (role IN ('Editor','Viewer'));
ALTER TABLE activities ADD CHECK ("end">"start" AND cost>=0);
ALTER TABLE expenses ADD CHECK (amount>0 AND currency='INR' AND status IN ('active','locked','void'));
ALTER TABLE expense_splits ADD CHECK (amount>=0 AND weight>=0);
ALTER TABLE settlements ADD CHECK (amount>0 AND "senderId"<>"recipientId" AND "proposerId"="senderId" AND state IN ('Pending','Rejected','Confirmed','Canceled') AND (state<>'Confirmed' OR ("confirmedAt" IS NOT NULL AND "confirmerId" IS NOT NULL AND "confirmerId"="recipientId")));
ALTER TABLE reservations ADD CHECK ("end">"start");
ALTER TABLE attachments ADD CHECK (num_nonnulls("expenseId","reservationId")=1 AND size BETWEEN 1 AND 2097152);
CREATE FUNCTION tripz_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Historical record is immutable'; END $$;
CREATE TRIGGER immutable_payment BEFORE UPDATE OR DELETE ON settlements FOR EACH ROW WHEN (OLD.state='Confirmed') EXECUTE FUNCTION tripz_immutable();
CREATE TRIGGER immutable_audit BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION tripz_immutable();
CREATE TRIGGER keep_expenses BEFORE DELETE ON expenses FOR EACH ROW EXECUTE FUNCTION tripz_immutable();
CREATE TRIGGER immutable_cost BEFORE UPDATE ON expenses FOR EACH ROW WHEN (OLD.status<>'active') EXECUTE FUNCTION tripz_immutable();
