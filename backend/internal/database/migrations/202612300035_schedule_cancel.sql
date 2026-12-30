ALTER TABLE scheduled_sms
    DROP CONSTRAINT scheduled_sms_state_check,
    ADD CONSTRAINT scheduled_sms_state_check
        CHECK(state IN ('queued','claimed','dispatching','done','failed','unknown','cancelled'));
