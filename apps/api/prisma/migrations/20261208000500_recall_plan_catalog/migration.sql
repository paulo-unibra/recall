-- Keep plan IDs and invoice snapshots for existing subscriptions and charges.
UPDATE "Plan"
SET "name" = 'Pessoa física', "monthlyCents" = 1099,
    "description" = '1 chip. Consulte os SMS da sua linha pelo painel.'
WHERE "id" = 'essential';

UPDATE "Plan"
SET "name" = 'Empresas', "monthlyCents" = 2999,
    "description" = 'Até 3 chips. Acompanhe as linhas e os SMS da sua empresa.'
WHERE "id" = 'professional';

-- The personalized Pro offer has no fixed amount or automatic subscription.
UPDATE "Plan" SET "active" = false WHERE "id" = 'business';
