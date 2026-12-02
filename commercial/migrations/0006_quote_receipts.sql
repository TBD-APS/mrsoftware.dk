-- One receipt per authenticated quote save. Existing quotes are unchanged.
CREATE TABLE sales_quote_receipts (
  save_key TEXT PRIMARY KEY NOT NULL,
  fingerprint TEXT NOT NULL,
  quote_id TEXT NOT NULL UNIQUE REFERENCES sales_quotes(id)
);
