-- Allow multiple open batches per credential so the dispatch pipeline can
-- saturate the provider in parallel. The unique index enforced one batch at a
-- time per credential; a plain index on the same partial predicate keeps the
-- COUNT query fast without the exclusivity constraint.
DROP INDEX sms_dispatch_one_open_account_idx;
CREATE INDEX sms_dispatch_open_batches_idx ON sms_dispatch_batches(credential_id) WHERE completed_at IS NULL;
