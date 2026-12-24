# Integration setup

Every integration exists as configuration plus (soon) an adapter, and is **off** by default. Turning one on
is the owner's decision, made with real credentials. Nothing in this build contacts an external service.

The database already carries the configuration surface:

```
IntegrationConfig(kind, provider, isEnabled, config, secretRef, lastRunAt, lastStatus)
SyncRun(integrationId, status, startedAt, finishedAt, rowsRead, rowsUpserted, rowsReview, error)
```

| Integration | Kind | Status in this build | What turning it on needs |
|---|---|---|---|
| Google Sheets (job source) | `GOOGLE_SHEETS` | Schema + polling design; **not active** | Service-account JSON (read-only), spreadsheet id, worksheet name; then explicit approval to start syncing |
| Telephony (click-to-call) | `TELEPHONY` | Data model (`Call`) + manual logging fallback | Provider account, API key, webhook URL; adapter per provider |
| Email | `EMAIL` | Notification rows are in-app only | SMTP or provider credentials, verified sender domain |
| WhatsApp Business | `WHATSAPP` | Schema only | Meta business account, template approval |
| Payment gateway | `PAYMENT_GATEWAY` | Internal payment records work without it | Gateway keys; live charges require explicit approval |
| Object storage | `STORAGE` | `FileAsset` metadata model; local driver planned | S3/R2 bucket and credentials |

## Credentials policy

- Secrets never live in the database: `IntegrationConfig.secretRef` points at a secret store entry, and
  `config` holds only non-secret settings.
- Never commit a credential, never paste one in chat. Provide it through environment variables or the
  secret input the platform offers.
- A connection is only "connected" when a real call succeeds. Until then it is
  `PENDING_EXTERNAL_CONFIGURATION`.

## Google Sheets specifics (designed, not activated)

Service account with read-only scope → back end fetches one spreadsheet/worksheet every five minutes →
rows are normalised and validated through the **same** rules as Excel import → `ExternalJobId` gives
idempotent upserts → a sync lock prevents overlapping runs → every run is recorded in `SyncRun` →
invalid rows go to the review queue → a deleted sheet row never deletes a portal job. Live activation needs
the owner's explicit go-ahead.
