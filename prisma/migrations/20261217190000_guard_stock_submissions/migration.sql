CREATE TABLE "StockSubmission" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StockSubmission_pkey" PRIMARY KEY ("id")
);
