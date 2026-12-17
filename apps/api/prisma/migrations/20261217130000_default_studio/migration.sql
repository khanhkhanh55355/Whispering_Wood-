UPDATE "Studio" SET slug = 'other', "updatedAt" = CURRENT_TIMESTAMP
WHERE LOWER(name) = LOWER('Studio khác') AND NOT EXISTS (SELECT 1 FROM "Studio" WHERE slug = 'other');
INSERT INTO "Studio" (id, slug, name, "sortOrder", "isActive", "updatedAt")
VALUES (gen_random_uuid(), 'other', 'Studio khác', 9999, TRUE, CURRENT_TIMESTAMP)
ON CONFLICT (slug) DO UPDATE SET "sortOrder" = 9999, "isActive" = TRUE;
