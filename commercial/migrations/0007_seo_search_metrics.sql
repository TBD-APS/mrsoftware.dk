-- Private Search Console measurements. A missing measurement stays NULL, even when other rows have zero clicks.
CREATE TABLE IF NOT EXISTS seo_search_metrics (
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL CHECK (period_end >= period_start),
  scope TEXT NOT NULL CHECK (scope IN ('domain', 'page', 'query')),
  subject TEXT NOT NULL,
  clicks INTEGER CHECK (clicks IS NULL OR clicks >= 0),
  impressions INTEGER CHECK (impressions IS NULL OR impressions >= 0),
  ctr REAL CHECK (ctr IS NULL OR ctr BETWEEN 0 AND 100),
  position REAL CHECK (position IS NULL OR position >= 1),
  note TEXT NOT NULL DEFAULT '',
  CHECK ((clicks IS NULL) = (impressions IS NULL)),
  CHECK (clicks IS NULL OR clicks <= impressions),
  PRIMARY KEY (period_end, period_start, scope, subject)
) WITHOUT ROWID;
