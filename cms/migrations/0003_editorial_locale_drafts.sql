CREATE TABLE editorial_translation_languages_v1 (
  page TEXT PRIMARY KEY NOT NULL,
  locales TEXT NOT NULL CHECK (json_valid(locales))
) STRICT;

CREATE TABLE editorial_locale_drafts_v1 (
  job_id TEXT PRIMARY KEY NOT NULL,
  entry TEXT NOT NULL,
  page TEXT NOT NULL,
  source TEXT NOT NULL,
  locale TEXT NOT NULL,
  part INTEGER NOT NULL,
  fields TEXT NOT NULL CHECK (json_valid(fields)),
  result TEXT CHECK (result IS NULL OR json_valid(result)),
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'queued', 'ready', 'failed', 'obsolete')),
  attempts INTEGER NOT NULL DEFAULT 0,
  due_ms INTEGER NOT NULL DEFAULT 0,
  UNIQUE (entry, source, locale, part)
) STRICT;

CREATE INDEX editorial_locale_drafts_due ON editorial_locale_drafts_v1 (state, due_ms);
