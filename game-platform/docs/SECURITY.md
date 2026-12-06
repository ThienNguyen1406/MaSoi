# Security, Privacy and Abuse Prevention

## 1. Threat model

Protect against:
- Account takeover and credential stuffing.
- Guest identity abuse.
- Room-code guessing and unauthorized joins.
- Forged WebSocket messages.
- Out-of-turn/illegal actions.
- Private card/role disclosure.
- Replay and duplicate actions.
- Spam, chat abuse and denial of service.
- Malicious uploads.
- Admin privilege escalation.
- Secret leakage through logs, URLs or client bundles.

## 2. Authentication

- Use a well-reviewed password hashing library supported by Workers runtime (Argon2id if runtime/package support is verified; otherwise a vetted alternative).
- Never store plaintext passwords.
- Prefer secure HttpOnly cookies where feasible.
- Rotate refresh tokens and support revocation.
- Use short-lived access tokens.
- Rotate signing keys with `kid`.
- Use generic login errors to reduce account enumeration.
- Rate limit registration, login, guest creation and refresh.
- Protect cookie-based state-changing requests against CSRF.
- Avoid long-lived credentials in localStorage.

## 3. WebSocket security

- Require short-lived room-bound ticket.
- Validate signature, issuer, audience, expiration, nonce and room ID.
- Validate Origin.
- Rate limit per socket and user.
- Set maximum message size.
- Validate every message schema.
- Bind identity to server-authenticated socket context.
- Never trust client-supplied player ID, role, seat, dice, cards or resulting state.
- Close sockets on ban/session revocation where feasible.

## 4. Game integrity

- Server-authoritative state.
- Server-side cryptographic randomness for shuffle/dice/role assignment.
- No client authority over timer or winner.
- Sequence numbers and state versions.
- Idempotency and replay protection.
- Separate public/private state projections.
- Do not log secrets, private hands or roles.
- Test malicious action sequences.

## 5. Data protection

- Minimize personal data.
- Avoid unnecessary device fingerprinting.
- Hash refresh tokens and sensitive lookup tokens.
- Validate/sanitize user-generated text.
- Define retention and deletion policies.
- Restrict admin access.
- Never expose D1 bindings or secrets to browser code.
- Use environment secrets for signing keys.
- Never commit `.dev.vars`, `.env`, private keys or production tokens.

## 6. Upload security

- Allowlist MIME types/extensions.
- Verify file signatures where practical.
- Limit size and image dimensions.
- Generate object keys server-side.
- Do not trust supplied filenames.
- Consider image re-encoding.
- Keep private uploads private; use signed URLs or controlled delivery.
- Rate limit uploads.

## 7. Moderation

- Report user/message/room.
- Block and mute.
- Temporary/permanent bans.
- Admin audit log.
- Chat rate limit and flood control.
- Define escalation and appeal process.
- No real-money gambling or cash prizes in MVP.

## 8. Operations

- Separate dev, staging and production.
- Least-privilege Cloudflare API tokens.
- Rotate secrets.
- Configure spending alerts and review usage.
- Monitor errors, latency and suspicious traffic.
- Back up/export important D1 data and test restore.
- Run dependency and secret scanning.
- Review package licenses and vulnerabilities.

## 9. Release checklist

- [ ] No secrets in repository/client bundle.
- [ ] Password hashing reviewed.
- [ ] Refresh rotation and logout revocation tested.
- [ ] Join ticket expires and cannot be replayed.
- [ ] Origin and payload validation active.
- [ ] All game actions server-validated.
- [ ] Private state tested against unauthorized clients.
- [ ] Rate limits enabled.
- [ ] Admin routes protected and audited.
- [ ] Retention/deletion documented.
- [ ] D1 backup/export and recovery tested.
