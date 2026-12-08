ALTER TABLE "Plan"
  ALTER COLUMN "monthlyCents" DROP NOT NULL,
  ADD COLUMN "published" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "maxChips" INTEGER,
  ADD COLUMN "displayOrder" INTEGER,
  ADD CONSTRAINT "Plan_maxChips_positive" CHECK ("maxChips" > 0);

UPDATE "Plan" SET "published" = true, "maxChips" = 1, "displayOrder" = 1 WHERE "id" = 'essential';
UPDATE "Plan" SET "published" = true, "maxChips" = 3, "displayOrder" = 2 WHERE "id" = 'professional';

INSERT INTO "Plan" ("id", "name", "monthlyCents", "description", "active", "published", "displayOrder")
VALUES ('pro', 'Pro', NULL, 'Conte o que você precisa para receber uma proposta.', false, true, 3);
