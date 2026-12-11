-- CreateTable
CREATE TABLE "ExpenseType" (
    "id" SERIAL NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ExpenseType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteCost" (
    "id" SERIAL NOT NULL,
    "movementId" INTEGER NOT NULL,
    "siteId" INTEGER NOT NULL,
    "typeId" INTEGER,
    "description" TEXT NOT NULL,
    "spentOn" DATE NOT NULL,

    CONSTRAINT "SiteCost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteCostItem" (
    "costId" INTEGER NOT NULL,
    "lineNo" INTEGER NOT NULL,
    "catalogItemId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "unitName" TEXT NOT NULL,
    "quantity" DECIMAL(14,2) NOT NULL,
    "lineTotal" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "SiteCostItem_pkey" PRIMARY KEY ("costId","lineNo")
);

-- CreateTable
CREATE TABLE "SiteCostImage" (
    "id" SERIAL NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "costId" INTEGER NOT NULL,
    "thumbKey" TEXT NOT NULL,
    "displayKey" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,

    CONSTRAINT "SiteCostImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseType_name_key" ON "ExpenseType"("name");

-- CreateIndex
CREATE UNIQUE INDEX "SiteCost_movementId_key" ON "SiteCost"("movementId");

-- CreateIndex
CREATE INDEX "SiteCost_siteId_spentOn_id_idx" ON "SiteCost"("siteId", "spentOn" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "SiteCost_typeId_idx" ON "SiteCost"("typeId");

-- CreateIndex
CREATE INDEX "SiteCostItem_catalogItemId_idx" ON "SiteCostItem"("catalogItemId");

-- CreateIndex
CREATE UNIQUE INDEX "SiteCostImage_thumbKey_key" ON "SiteCostImage"("thumbKey");

-- CreateIndex
CREATE UNIQUE INDEX "SiteCostImage_displayKey_key" ON "SiteCostImage"("displayKey");

-- CreateIndex
CREATE INDEX "SiteCostImage_costId_id_idx" ON "SiteCostImage"("costId", "id");

-- AddForeignKey
ALTER TABLE "SiteCost" ADD CONSTRAINT "SiteCost_movementId_fkey" FOREIGN KEY ("movementId") REFERENCES "CashMovement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteCost" ADD CONSTRAINT "SiteCost_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteCost" ADD CONSTRAINT "SiteCost_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "ExpenseType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteCostItem" ADD CONSTRAINT "SiteCostItem_costId_fkey" FOREIGN KEY ("costId") REFERENCES "SiteCost"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteCostItem" ADD CONSTRAINT "SiteCostItem_catalogItemId_fkey" FOREIGN KEY ("catalogItemId") REFERENCES "CatalogItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteCostImage" ADD CONSTRAINT "SiteCostImage_costId_fkey" FOREIGN KEY ("costId") REFERENCES "SiteCost"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Starter expense types, added once. They are ordinary editable records afterwards.
INSERT INTO "ExpenseType" ("name") VALUES ('يوميات عمال'), ('نقل'), ('نثريات');

-- The allowed shapes gain SITE_COST: money leaves a treasury or a custody and goes to no account.
ALTER TABLE "CashMovement" DROP CONSTRAINT "CashMovement_sides";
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
        WHEN 'SITE_COST' THEN num_nonnulls("fromTreasuryId", "fromCustodianId") = 1 AND num_nonnulls("toTreasuryId", "toCustodianId") = 0
        WHEN 'REVERSAL' THEN num_nonnulls("fromTreasuryId", "fromCustodianId", "toTreasuryId", "toCustodianId") > 0
        ELSE FALSE
    END
);
