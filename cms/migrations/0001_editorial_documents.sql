CREATE TABLE editorial_documents_v1 (
  product TEXT NOT NULL,
  tenant TEXT NOT NULL,
  site TEXT NOT NULL,
  entry TEXT NOT NULL,
  version TEXT NOT NULL,
  state TEXT NOT NULL CHECK (json_valid(state) AND json_extract(state, '$.version') IS version),
  PRIMARY KEY (product, tenant, site, entry)
) STRICT;
