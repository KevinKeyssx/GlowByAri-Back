-- CreateIndex
CREATE INDEX "product_variants_stock_idx" ON "product_variants"("stock");

-- CreateIndex
CREATE INDEX "products_isActive_createdAt_idx" ON "products"("isActive", "createdAt");

-- CreateIndex
CREATE INDEX "products_isActive_minEffectivePrice_idx" ON "products"("isActive", "minEffectivePrice");

-- CreateIndex
CREATE INDEX "products_isActive_discountPrice_idx" ON "products"("isActive", "discountPrice");
