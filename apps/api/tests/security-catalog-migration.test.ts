import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';

it('replays catalog migration with legacy collisions, aliases and duplicate reviews without changing persisted data', () => {
  const url = process.env.DATABASE_URL!;
  expect(new URL(url).pathname).toBe('/whispering_test');
  const schema = `migration_fixture_${randomUUID().replace(/-/g, '')}`;
  const migration = readFileSync(
    'prisma/migrations/20261217074008_anti_abuse_catalog_primitives/migration.sql',
    'utf8',
  );
  const sql = `
BEGIN;
CREATE SCHEMA "${schema}";
SET LOCAL search_path TO "${schema}";
CREATE TABLE "User" (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), email TEXT);
CREATE TABLE "Order" (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "customerEmail" TEXT);
CREATE TABLE "Product" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), publisher TEXT,
  "originCountry" TEXT DEFAULT 'CN', "isPublished" BOOLEAN DEFAULT true,
  "updatedAt" TIMESTAMPTZ DEFAULT now(), "ratingCount" INTEGER DEFAULT 0,
  "ratingAvg" DECIMAL(3,2) DEFAULT 0
);
CREATE TABLE "Review" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "productId" UUID,
  "userId" UUID, "createdAt" TIMESTAMPTZ DEFAULT now(),
  rating INTEGER, "isVisible" BOOLEAN DEFAULT true
);
INSERT INTO "User" (email) VALUES (' A.B+tag@Googlemail.com '), ('A.B+tag@EXAMPLE.com');
INSERT INTO "Order" ("customerEmail") VALUES (' A.B+other@Gmail.com '), (NULL);
INSERT INTO "Product" (publisher) VALUES (' Studio A '), ('studio a'), ('A!'), ('A?'), ('中文'), ('   '), (NULL);
INSERT INTO "Review" ("productId", "userId", rating, "createdAt")
SELECT p.id, u.id, 1, '2020-01-01' FROM "Product" p CROSS JOIN "User" u WHERE p.publisher='A!' LIMIT 1;
INSERT INTO "Review" ("productId", "userId", rating, "createdAt")
SELECT "productId", "userId", 5, '2026-01-01' FROM "Review";
INSERT INTO "Review" ("productId", "userId", rating)
SELECT id, NULL, 3 FROM "Product" WHERE publisher='A!';
INSERT INTO "Review" ("productId", "userId", rating)
SELECT id, NULL, 4 FROM "Product" WHERE publisher='A!';
${migration}
DO $$
DECLARE linked UUID;
BEGIN
  IF (SELECT COUNT(*) FROM "Studio") <> 4 THEN RAISE EXCEPTION 'Studio case folding failed'; END IF;
  IF EXISTS (SELECT 1 FROM "Studio" WHERE slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$') THEN RAISE EXCEPTION 'Invalid slug'; END IF;
  IF (SELECT COUNT(*) FROM "Product" WHERE "studioId" IS NOT NULL) <> 5 THEN RAISE EXCEPTION 'Publisher backfill failed'; END IF;
  IF (SELECT COUNT(DISTINCT "studioId") FROM "Product" WHERE LOWER(BTRIM(publisher))='studio a') <> 1 THEN RAISE EXCEPTION 'Case variants not merged'; END IF;
  IF (SELECT COUNT(*) FROM "Product" WHERE "originCountry"='CN') <> 7 THEN RAISE EXCEPTION 'Origin data lost'; END IF;
  IF (SELECT COUNT(*) FROM "Review") <> 3 OR (SELECT rating FROM "Review" WHERE "userId" IS NOT NULL) <> 5 THEN RAISE EXCEPTION 'Review dedup failed'; END IF;
  IF (SELECT "ratingCount" FROM "Product" WHERE publisher='A!') <> 3 OR (SELECT "ratingAvg" FROM "Product" WHERE publisher='A!') <> 4 THEN RAISE EXCEPTION 'Stale ratings'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "User" WHERE "canonicalEmail"='ab@gmail.com') OR NOT EXISTS (SELECT 1 FROM "User" WHERE "canonicalEmail"='a.b+tag@example.com') THEN RAISE EXCEPTION 'User canonical backfill failed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "Order" WHERE "canonicalEmail"='ab@gmail.com') OR (SELECT COUNT(*) FROM "Order" WHERE "canonicalEmail" IS NULL) <> 1 THEN RAISE EXCEPTION 'Order canonical backfill failed'; END IF;
  IF EXISTS (SELECT 1 FROM "Product" WHERE "isCollectorHighlight" OR "collectorBadge" IS NOT NULL OR "collectorSortOrder" <> 0) THEN RAISE EXCEPTION 'Bad collector defaults'; END IF;
  BEGIN
    INSERT INTO "Review" ("productId", "userId", rating) SELECT "productId", "userId", 4 FROM "Review" WHERE "userId" IS NOT NULL;
    RAISE EXCEPTION 'Review uniqueness not enforced';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    INSERT INTO "Studio" (id, slug, name, "updatedAt") SELECT gen_random_uuid(), 'other-slug', UPPER(name), now() FROM "Studio" LIMIT 1;
    RAISE EXCEPTION 'Name uniqueness not enforced';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    INSERT INTO "Studio" (id, slug, name, "updatedAt") SELECT gen_random_uuid(), UPPER(slug), 'Other name', now() FROM "Studio" LIMIT 1;
    RAISE EXCEPTION 'Slug uniqueness not enforced';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  SELECT "studioId" INTO linked FROM "Product" WHERE publisher='A!';
  BEGIN
    DELETE FROM "Studio" WHERE id=linked;
    RAISE EXCEPTION 'Studio Restrict not enforced';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $$;
ROLLBACK;
`;
  const result = spawnSync(
    process.execPath,
    [
      'node_modules/prisma/build/index.js',
      'db',
      'execute',
      '--stdin',
      '--schema',
      'prisma/schema.prisma',
    ],
    {
      input: sql,
      encoding: 'utf8',
      timeout: 25000,
      env: { ...process.env, DATABASE_URL: url },
    },
  );
  expect(result.error).toBeUndefined();
  expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
}, 30000);
