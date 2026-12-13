CREATE TABLE sales_shop_orders (
  session_id TEXT PRIMARY KEY CHECK (length(session_id) BETWEEN 8 AND 200),
  fingerprint TEXT NOT NULL CHECK (length(fingerprint) = 64),
  quote_id TEXT NOT NULL REFERENCES sales_quotes(id),
  created_at TEXT NOT NULL
);
