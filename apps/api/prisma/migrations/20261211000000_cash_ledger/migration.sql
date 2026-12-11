-- CreateEnum
CREATE TYPE "CashMovementType" AS ENUM ('OPENING', 'DEPOSIT', 'WITHDRAWAL', 'TRANSFER', 'CUSTODY_HANDOVER', 'CUSTODY_RETURN', 'CUSTODY_PAYOUT', 'REVERSAL');

-- CreateTable
CREATE TABLE "Treasury" (
    "id" SERIAL NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Treasury_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashMovement" (
    "id" SERIAL NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "requestKey" UUID NOT NULL,
    "type" "CashMovementType" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "fromTreasuryId" INTEGER,
    "toTreasuryId" INTEGER,
    "fromCustodianId" INTEGER,
    "toCustodianId" INTEGER,
    "note" TEXT NOT NULL,
    "actorId" INTEGER NOT NULL,
    "actorName" TEXT NOT NULL,
    "reversesId" INTEGER,

    CONSTRAINT "CashMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Treasury_name_key" ON "Treasury"("name");

-- CreateIndex
CREATE UNIQUE INDEX "CashMovement_requestKey_key" ON "CashMovement"("requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "CashMovement_reversesId_key" ON "CashMovement"("reversesId");

-- CreateIndex
CREATE INDEX "CashMovement_fromTreasuryId_id_idx" ON "CashMovement"("fromTreasuryId", "id");

-- CreateIndex
CREATE INDEX "CashMovement_toTreasuryId_id_idx" ON "CashMovement"("toTreasuryId", "id");

-- CreateIndex
CREATE INDEX "CashMovement_fromCustodianId_id_idx" ON "CashMovement"("fromCustodianId", "id");

-- CreateIndex
CREATE INDEX "CashMovement_toCustodianId_id_idx" ON "CashMovement"("toCustodianId", "id");

-- CreateIndex
CREATE INDEX "CashMovement_actorId_idx" ON "CashMovement"("actorId");

-- AddForeignKey
ALTER TABLE "CashMovement" ADD CONSTRAINT "CashMovement_fromTreasuryId_fkey" FOREIGN KEY ("fromTreasuryId") REFERENCES "Treasury"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashMovement" ADD CONSTRAINT "CashMovement_toTreasuryId_fkey" FOREIGN KEY ("toTreasuryId") REFERENCES "Treasury"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashMovement" ADD CONSTRAINT "CashMovement_fromCustodianId_fkey" FOREIGN KEY ("fromCustodianId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashMovement" ADD CONSTRAINT "CashMovement_toCustodianId_fkey" FOREIGN KEY ("toCustodianId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashMovement" ADD CONSTRAINT "CashMovement_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashMovement" ADD CONSTRAINT "CashMovement_reversesId_fkey" FOREIGN KEY ("reversesId") REFERENCES "CashMovement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Each movement type has one allowed shape, so a row can never create or lose money by mistake.
ALTER TABLE "CashMovement" ADD CONSTRAINT "CashMovement_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "CashMovement" ADD CONSTRAINT "CashMovement_sides" CHECK (
    num_nonnulls("fromTreasuryId", "fromCustodianId") <= 1
    AND num_nonnulls("toTreasuryId", "toCustodianId") <= 1
    AND ("type" = 'REVERSAL') = ("reversesId" IS NOT NULL)
    AND CASE "type"
        WHEN 'OPENING' THEN "toTreasuryId" IS NOT NULL AND num_nonnulls("fromTreasuryId", "fromCustodianId") = 0
        WHEN 'DEPOSIT' THEN "toTreasuryId" IS NOT NULL AND num_nonnulls("fromTreasuryId", "fromCustodianId") = 0
        WHEN 'WITHDRAWAL' THEN "fromTreasuryId" IS NOT NULL AND num_nonnulls("toTreasuryId", "toCustodianId") = 0
        WHEN 'TRANSFER' THEN "fromTreasuryId" IS NOT NULL AND "toTreasuryId" IS NOT NULL AND "fromTreasuryId" <> "toTreasuryId"
        WHEN 'CUSTODY_HANDOVER' THEN "fromTreasuryId" IS NOT NULL AND "toCustodianId" IS NOT NULL
        WHEN 'CUSTODY_PAYOUT' THEN "fromTreasuryId" IS NOT NULL AND "toCustodianId" IS NOT NULL
        WHEN 'CUSTODY_RETURN' THEN "fromCustodianId" IS NOT NULL AND "toTreasuryId" IS NOT NULL
        WHEN 'REVERSAL' THEN num_nonnulls("fromTreasuryId", "fromCustodianId", "toTreasuryId", "toCustodianId") > 0
    END
);

-- Money history is corrected with a reversing movement, never rewritten.
CREATE FUNCTION reject_cash_rewrite() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'CashMovement is append-only';
END;
$$;
CREATE TRIGGER cash_movement_append_only BEFORE UPDATE OR DELETE ON "CashMovement"
FOR EACH ROW EXECUTE FUNCTION reject_cash_rewrite();
