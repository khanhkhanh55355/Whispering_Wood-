-- 1. Add TOTP one-time recovery code hashes on User (SHA-256/HMAC-SHA256 digests)
ALTER TABLE "public"."User"
  ADD COLUMN "totpRecoveryHashes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- 2. Enforce append-only AuditLog (block UPDATE unconditionally; block DELETE unless transaction-local test cleanup GUC is set)
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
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

DROP TRIGGER IF EXISTS trg_audit_log_append_only ON "public"."AuditLog";
CREATE TRIGGER trg_audit_log_append_only
  BEFORE UPDATE OR DELETE ON "public"."AuditLog"
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_audit_log_mutation();
