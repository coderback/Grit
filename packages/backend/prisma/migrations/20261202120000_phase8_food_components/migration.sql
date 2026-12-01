-- CreateTable
CREATE TABLE "food_components" (
    "dishId" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "grams" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "food_components_pkey" PRIMARY KEY ("dishId","ingredientId")
);

-- CreateIndex
CREATE INDEX "food_components_ingredientId_idx" ON "food_components"("ingredientId");

-- AddForeignKey
ALTER TABLE "food_components" ADD CONSTRAINT "food_components_dishId_fkey" FOREIGN KEY ("dishId") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_components" ADD CONSTRAINT "food_components_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Only the backend and the importers read and write it, like every other table
ALTER TABLE "food_components" ENABLE ROW LEVEL SECURITY;
