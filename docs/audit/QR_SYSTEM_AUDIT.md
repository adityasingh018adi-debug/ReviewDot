# ReviewDot — QR System Audit

Finding IDs refer to [AUDIT_REPORT.md](AUDIT_REPORT.md).

## How it works today

- One `qr_campaigns` row per printed code.
  - `public_id`: 10 crypto-random characters from `generatePublicId()`. This is the only lookup key.
  - `reference_code`: e.g. `RD-LL-TH-T04`, a human label that is never used for lookups.
- The encoded URL is `https://reviewdot.in/r/{public_id}`.
- The destination is dynamic: the code always points at ReviewDot, and the page resolves the outlet, product and review links at scan time. Re-pointing a printed code needs no reprint.
- QR encoding is done in-house (`src/lib/qr.ts`, unit-tested and decoded back with `jsqr` in tests). It renders dark-on-light only.

## Requirement checklist

| Requirement | Status | Note |
|---|---|---|
| Unique secure tokens | Done | crypto-random, ~59 bits; enumeration is infeasible |
| Business / Outlet / Table / Product / Campaign / Packaging / Counter types | Mostly | enum `campaign_type`: table, counter, receipt, packaging, delivery, staff, product, event, custom. "Business" and "outlet" codes are a table or custom code at an outlet. Add `outlet` and `business` values only if the studio needs them as labels |
| Dynamic destinations | Done | Resolved at scan time |
| PNG download | **Partial (M7)** | `downloadQRPng` exists in `src/lib/export.ts`, but the live Campaigns card offers SVG only |
| SVG download | Done | 1024 px, quiet zone |
| Printable PDF / labels | **Missing (M7)** | Recommend a print page (`/app/campaigns/print?ids=…`) using CSS print layout: table tents and A4 label sheets. No PDF library needed |
| Activation / deactivation | Done | active / paused / archived; paused and archived codes record nothing |
| QR analytics | Done | scans, reviews and click-throughs per code (0007) |
| Scan tracking | Done, but forgeable (C1) | Direct inserts can fake scans until 0022 |
| Ownership validation | Done | Every journey step re-resolves the campaign from `public_id`; client-carried ids are checked against it |
| Redirect validation | Done | Destinations come from the outlet configuration, must be `http(s)`, and are never taken from the request |
| Open redirect | Not vulnerable | — |
| Token enumeration | Not vulnerable | Random ids; scan rate limited (but see H4) |
| Deleted / expired codes | Partial | Archived and paused codes show a neutral page. **No expiry date** field (M7). Unknown codes return HTTP 200 (L2) |
| No private data on QR routes | **Partial (C1)** | The page shows only business and outlet names, but its HTML carries internal UUIDs |
| Permanent demo QR | Done | `/r/demo`, synthetic data, labelled |

## Verification performed

- `qr.test.ts`: encoding is round-trip decoded.
- e2e:
  - "an unknown code never reveals a business";
  - "a happy customer posts to Google in one tap";
  - "keeps a critical customer private…" (no review gating).
- Live: `/r/zzzzzzzzzz` shows the neutral page; `/r/demo` loads.

**Not verified:** each QR code already printed for real businesses. The brief asks that every published code be tested. That needs a list of active codes from the production database: a read-only query you can run (below), and I will add an automated check that fetches each one.

```sql
select public_id, reference_code, status from qr_campaigns where status = 'active' order by created_at;
```

## Proposed QR Studio work

1. PNG and SVG buttons on every card, plus "Download all as ZIP" per outlet.
2. A print page: table tents (A6, 2 per A4) and an A4 label sheet, each with the outlet name, the reference code and "Scan to share feedback".
3. Optional `expires_at` and `starts_at` on `qr_campaigns`, honoured by `app_campaign_is_live()`.
4. HTTP 404 for unknown codes and 410 for archived ones, keeping the same friendly page.
5. Stop serialising UUIDs into the scan page (part of C1).
