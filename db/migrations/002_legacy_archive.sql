SET LOCAL search_path=dreamarena,pg_catalog;
-- Restricted, exact-byte import quarantine, not an authoritative operational balance.
CREATE TABLE legacy_archives(
 source_name text NOT NULL CHECK(length(source_name) BETWEEN 1 AND 100),
 file_sha256 text NOT NULL CHECK(file_sha256 ~ '^[0-9a-f]{64}$'),
 contents bytea NOT NULL,
 record_count bigint NOT NULL CHECK(record_count>=0),
 imported_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(source_name,file_sha256)
);
REVOKE ALL ON legacy_archives FROM PUBLIC,dreamarena_app;
