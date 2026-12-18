ALTER TABLE "IncomeSource" ADD COLUMN "category" TEXT NOT NULL DEFAULT 'SALARIO';
ALTER TABLE "FixedExpense" ADD COLUMN "category" TEXT NOT NULL DEFAULT 'GERAL';
ALTER TABLE "OneOffSpend" ADD COLUMN "category" TEXT NOT NULL DEFAULT 'GERAL';

CREATE INDEX "IncomeSource_householdId_category_idx" ON "IncomeSource"("householdId", "category");
CREATE INDEX "FixedExpense_householdId_category_idx" ON "FixedExpense"("householdId", "category");
CREATE INDEX "OneOffSpend_householdId_category_idx" ON "OneOffSpend"("householdId", "category");

DO $$
DECLARE
  h RECORD;
BEGIN
  FOR h IN SELECT id FROM "Household" LOOP
    UPDATE "IncomeSource"
      SET "category" = 'VR', "name" = 'VR (vale-refeição)', "amountCents" = 118800, "updatedAt" = NOW()
      WHERE "id" = (
        SELECT "id" FROM "IncomeSource"
        WHERE "householdId" = h.id AND ("category" = 'VR' OR "name" ILIKE '%vr%')
        ORDER BY "createdAt" ASC
        LIMIT 1
      );

    IF NOT EXISTS (SELECT 1 FROM "IncomeSource" WHERE "householdId" = h.id AND "category" = 'VR') THEN
      INSERT INTO "IncomeSource" ("id", "householdId", "name", "amountCents", "category", "active", "createdAt", "updatedAt")
      VALUES ('vr_credito_' || h.id, h.id, 'VR (vale-refeição)', 118800, 'VR', TRUE, NOW(), NOW());
    END IF;

    UPDATE "FixedExpense"
      SET "category" = 'VR_ALIMENTACAO', "name" = 'Alimentação (VR)', "amountCents" = 66000, "updatedAt" = NOW()
      WHERE "id" = (
        SELECT "id" FROM "FixedExpense"
        WHERE "householdId" = h.id AND ("name" ILIKE '%almoço%' OR "name" ILIKE '%alimenta%')
        ORDER BY "createdAt" ASC
        LIMIT 1
      );

    IF NOT EXISTS (SELECT 1 FROM "FixedExpense" WHERE "householdId" = h.id AND "category" = 'VR_ALIMENTACAO') THEN
      INSERT INTO "FixedExpense" ("id", "householdId", "name", "amountCents", "category", "active", "createdAt", "updatedAt")
      VALUES ('vr_alimentacao_' || h.id, h.id, 'Alimentação (VR)', 66000, 'VR_ALIMENTACAO', TRUE, NOW(), NOW());
    END IF;

    UPDATE "FixedExpense"
      SET "category" = 'VR_LAZER', "name" = 'Lazer (VR)', "amountCents" = 12800, "updatedAt" = NOW()
      WHERE "id" = (
        SELECT "id" FROM "FixedExpense"
        WHERE "householdId" = h.id AND "name" ILIKE '%lazer%'
        ORDER BY "createdAt" ASC
        LIMIT 1
      );

    IF NOT EXISTS (SELECT 1 FROM "FixedExpense" WHERE "householdId" = h.id AND "category" = 'VR_LAZER') THEN
      INSERT INTO "FixedExpense" ("id", "householdId", "name", "amountCents", "category", "active", "createdAt", "updatedAt")
      VALUES ('vr_lazer_' || h.id, h.id, 'Lazer (VR)', 12800, 'VR_LAZER', TRUE, NOW(), NOW());
    END IF;

    UPDATE "FixedExpense"
      SET "category" = 'VR_MERCADO', "name" = 'Mercado (VR)', "amountCents" = 40000, "updatedAt" = NOW()
      WHERE "id" = (
        SELECT "id" FROM "FixedExpense"
        WHERE "householdId" = h.id AND "name" ILIKE '%mercado%'
        ORDER BY "createdAt" ASC
        LIMIT 1
      );

    IF NOT EXISTS (SELECT 1 FROM "FixedExpense" WHERE "householdId" = h.id AND "category" = 'VR_MERCADO') THEN
      INSERT INTO "FixedExpense" ("id", "householdId", "name", "amountCents", "category", "active", "createdAt", "updatedAt")
      VALUES ('vr_mercado_' || h.id, h.id, 'Mercado (VR)', 40000, 'VR_MERCADO', TRUE, NOW(), NOW());
    END IF;
  END LOOP;
END $$;
