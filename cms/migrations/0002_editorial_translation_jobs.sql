CREATE TABLE editorial_translation_jobs_v1 (
  job_id TEXT PRIMARY KEY NOT NULL,
  actor TEXT NOT NULL,
  entry TEXT NOT NULL,
  expected_version TEXT,
  locale TEXT NOT NULL CHECK (locale IN ('da', 'en')),
  field_ids TEXT NOT NULL CHECK (json_valid(field_ids)),
  input_hash TEXT NOT NULL,
  expires_ms INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('submitting', 'queued', 'ready', 'failed')),
  result TEXT CHECK (result IS NULL OR json_valid(result))
) STRICT;
CREATE INDEX editorial_translation_jobs_expiry ON editorial_translation_jobs_v1(expires_ms);
CREATE INDEX editorial_translation_jobs_actor_expiry ON editorial_translation_jobs_v1(actor, expires_ms);
