# Mailgun provider: Tasks

Status: Approved 2026-12-15

## M1 Phase A, read-only (branch `feat/mailgun-m1-read`, needs core 7.1 and 7.2)

- [x] M1.1 Credentials, regions and help text. (MG-1.1–1.4, 2.5)
- [x] M1.2 Client: Basic auth, region hosts, query and JSON bodies. (MG-1.3, 1.5)
- [x] M1.3 Errors, and verification through `GET /v4/domains?limit=1`. (MG-2, MG-5)
- [x] M1.4 Paging: link, skip and token, with tests that a foreign link is dropped. (MG-4.2, 4.3)
- [x] M1.5 Register the provider with its logo. Coverage test against `operations.json`, with known gaps that only shrink. (MG-3.1)
- [x] M1.6 Domains, webhooks, tracking, domain keys, messages, queues. (MG-3.2, 4.1, 4.4)
- [x] M1.7 Events, logs, metrics, tags, bounce classification. (MG-3.2)
- [x] M1.8 Suppressions, routes, mailing lists, templates, forwards. (MG-3.2)
- [x] M1.9 IPs, IP pools, dynamic pools, warmup, alerts, limits. (MG-3.2)
- [x] M1.10 Account, subaccounts, keys, credentials, users, IP allowlist. No Phase A gaps left. (MG-3.1, 3.2)
- [ ] M1.11 Opt-in smoke test; `.env.example` and README. With a real key, settle design §6. (MG-7.2) The test is written but has not run yet: it needs a key.

## M2 Phase B, writes (branch `feat/mailgun-m2-write`, needs core 7.3)

- [x] M2.1 Client: multipart and form bodies, repeated list fields. (MG-3.3)
- [x] M2.2 Messages: send, send MIME, resend, delete scheduled mail. (MG-3.4, 6.2)
- [x] M2.3 Domains, webhooks, tracking, domain keys, DKIM rotation.
- [x] M2.4 Suppressions, routes, mailing lists, forwards, with CSV imports.
- [x] M2.5 Domain and account templates.
- [x] M2.6 IPs, IP pools, dynamic pools, warmup.
- [x] M2.7 Tags, alerts, limits, account, subaccounts, keys, credentials, IP allowlist. (MG-6.1)
- [x] M2.8 The coverage test has no gaps left. (MG-3.1)

## M3 Multi-line fields and labels (branch `feat/core-m8-multiline`, needs core 8.1 and 8.2)

Status: Approved 2026-12-15.

- [ ] M3.1 Mark the fields in design §5 as multi-line and drop their trimming. Tests: text with line breaks and indentation arrives unchanged apart from `\r\n` in the multipart body; blank text is refused. (MG-3.8)
- [ ] M3.2 Labels for the `o:` and `t:` parameters; README calls test mode by its new label. (MG-3.8)
