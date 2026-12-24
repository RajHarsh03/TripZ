ALTER TABLE settlements ADD COLUMN "paymentMethod" TEXT
  CHECK ("paymentMethod" IN ('UPI', 'Cash'));
