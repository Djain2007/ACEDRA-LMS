# Acedra LMS — Outbound Email & SMTP Configuration Guide

Each institution in Acedra manages its own independent email transport settings stored in `email_configs`.

---

## 1. Supported Transport Modes

1. **External SMTP Relay (`providerType: 'smtp'`)**: Connects via `nodemailer` using `STARTTLS` (port `587`), implicit `SSL/TLS` (port `465`), or plaintext relay (`none` for private internal relays). Supports `LOGIN`, `PLAIN`, `CRAM-MD5`, and unauthenticated (`none`) relay auth.
2. **Local Console Capture (`providerType: 'console'`)**: Default safe mode prior to configuring SMTP. Logs outbound messages cleanly in server output and records `email_delivery_logs` without external network calls.
3. **Global Env Fallback**: If an institution has no enabled DB `email_configs` row, Acedra checks `ACEDRA_SMTP_HOST`, `ACEDRA_SMTP_PORT`, `ACEDRA_SMTP_USER`, `ACEDRA_SMTP_PASS`, and `ACEDRA_SMTP_FROM`.

---

## 2. Secret Protection & API Masking

- SMTP passwords are encrypted at rest with **AES-256-GCM** using `ACEDRA_ENCRYPTION_KEY` before writing to `email_configs.password_encrypted`.
- `GET /api/v1/email/config` returns `hasPassword: boolean` and **never** returns plaintext or encrypted credentials.

---

## 3. Diagnostic Verification & Honest Reporting

In **Admin → Settings → Email (`/admin/settings/email`) → SMTP Server**:
- **Verify Connection**: Executes `transport.verify()` (`POST /api/v1/email/test`, `action: 'verify'`) to confirm DNS, TCP connectivity, TLS handshake, and SMTP authentication.
- **Send Test Email**: Submits a diagnostic message to a chosen address and logs the relay response in `email_delivery_logs`.
- **Important**: SMTP relay `250 OK` acceptance confirms handoff to the mail relay, not downstream inbox placement. Production domains should publish valid **SPF**, **DKIM**, and **DMARC** DNS records matching the configured `senderEmail` domain.

---

## 4. Bounce & Delivery Status Webhooks

`POST /api/v1/email/webhooks` accepts signed provider callbacks authenticated with header `x-acedra-webhook-secret` matching `ACEDRA_EMAIL_WEBHOOK_SECRET` (using constant-time `crypto.timingSafeEqual`):

```json
{
  "providerMessageId": "<message-id>",
  "status": "bounced",
  "reason": "550 5.1.1 User Unknown"
}
```
