-- Which repository a tool comes from: the number the Git host gives it, not its name, which another one can take. One tool in use
-- for each. And, of each version published from the portal, the commit it was read from and who published it.
ALTER TABLE tool_registry ADD COLUMN repository bigint;
CREATE UNIQUE INDEX tool_registry_active_repository ON tool_registry (repository) WHERE state = 'active';
ALTER TABLE tool_bundles ADD COLUMN source_commit text CHECK (source_commit ~ '^[0-9a-f]{40}$');
ALTER TABLE tool_bundles ADD COLUMN published_by text;
ALTER TABLE tool_bundles ADD COLUMN published_at bigint;
