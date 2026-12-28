-- Allow PostgreSQL FK ON DELETE SET NULL (actorId -> NULL only) while keeping all AuditLog content strictly immutable.
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD."actorId" IS NOT NULL
      AND NEW."actorId" IS NULL
      AND NEW."id" IS NOT DISTINCT FROM OLD."id"
      AND NEW."actorRole" IS NOT DISTINCT FROM OLD."actorRole"
      AND NEW."action" IS NOT DISTINCT FROM OLD."action"
      AND NEW."entityType" IS NOT DISTINCT FROM OLD."entityType"
      AND NEW."entityId" IS NOT DISTINCT FROM OLD."entityId"
      AND NEW."beforeJson" IS NOT DISTINCT FROM OLD."beforeJson"
      AND NEW."afterJson" IS NOT DISTINCT FROM OLD."afterJson"
      AND NEW."reason" IS NOT DISTINCT FROM OLD."reason"
      AND NEW."ipAddress" IS NOT DISTINCT FROM OLD."ipAddress"
      AND NEW."createdAt" IS NOT DISTINCT FROM OLD."createdAt"
    THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'AuditLog is append-only and cannot be updated';
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF current_setting('whispering.allow_audit_delete', true) = 'true' THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'AuditLog is append-only and cannot be deleted';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
