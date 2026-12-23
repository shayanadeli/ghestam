-- Synthetic QA seed data for the isolated local D1 integration instance ONLY.
-- Contains no production data and no real secrets.
INSERT INTO users (id, telegram_id, chat_id, name, monthly_income, remind_days, remind_hour, weekly_summary, ics_token, login_token, theme, color_mode)
VALUES (1, 100001, 100001, 'کاربر تست یک', 25000000, '[3,1,0]', 9, 1,
        'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        '111111111111111111111111111111111111111111111111',
        'navy', 'auto');

INSERT INTO users (id, telegram_id, chat_id, name, ics_token, login_token)
VALUES (2, 100002, 100002, 'کاربر تست دو',
        'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        '222222222222222222222222222222222222222222222222');

-- One-time auth token valid until 2099 and one already expired in 2020.
INSERT INTO auth_tokens (token, user_id, expires_at)
VALUES ('eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', 1, '2099-01-01T00:00:00.000Z');
INSERT INTO auth_tokens (token, user_id, expires_at)
VALUES ('ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff', 1, '2020-01-01T00:00:00.000Z');
