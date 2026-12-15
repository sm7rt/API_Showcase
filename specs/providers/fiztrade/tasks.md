# FizTrade provider: Tasks

Status: Draft. Starts after the requirements and design are approved. Needs core M6.

## F1 Phase A, read-only (branch `feat/fiztrade-f1-read`)

- [ ] F1.1 Credentials, environments and help text. (FIZ-1.1–1.3, 2.5)
- [ ] F1.2 Client: token placement, no redirects, JSON by content, HTML pages dropped. (FIZ-1.4–1.6, 4.1, 5.3)
- [ ] F1.3 Errors and `isFailure`. (FIZ-5)
- [ ] F1.4 Verification through `GetSpotPriceData`. (FIZ-2)
- [ ] F1.5 The nine read actions, with a request-building test each. (FIZ-3.1, 4.2, 4.3)
- [ ] F1.6 Register the provider, add its logo, and test connect → run → result against a mocked API, checking that the token appears nowhere. (FIZ-6.1)
- [ ] F1.7 Opt-in smoke test; `.env.example` and README. With a real token, compare the result columns with real responses and correct design §3. (FIZ-6.2)

## F2 Phase B, trading

Blocked: needs the FizConnect documentation or a Staging token, then its own spec update and approval. (FIZ-3.2)
