CREATE TABLE api_keys (
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  key_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX api_keys_owner_lookup ON api_keys(owner_id, created_at DESC);

-- Lets the API authenticate, list and revoke API keys, and record last use.
GRANT SELECT, INSERT, UPDATE ON api_keys TO daymark_runtime;
