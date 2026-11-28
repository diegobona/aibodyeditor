# Credit pack unit economics — 2026-11-28

This began as a read-only pricing analysis. The comparison below preserves the earlier two-pack calculations; the three-pack offer approved afterward is recorded separately at the end.

## Verified inputs

- `config/body-editor.ts:35` fixes the body editor model to `gpt-image-2.5-1k`; the current production build contains the same value. `libs/ai/body-edit.ts` sends `n=1` with one image-edit request and no application-level automatic retry.
- The Tuzi model page was read in Microsoft Edge with CNY and recharge pricing selected. The logged-in Tier 2 display listed the default group at CNY 0.02 per request (Codex was a separate, higher-priced group). Tuzi explicitly describes this name as its routing alias, not an official OpenAI model ID.
- The account's usage log on 2026-11-28 contained multiple completed default-group calls for this model, each charged CNY 0.020000. This supports using CNY 0.02 per normal completed edit. No new generation or payment was initiated. The research tab was closed.
- A read-only Stripe account retrieval confirmed the configured project account is in HK with default currency HKD. This does not establish a custom fee schedule or that every payment must settle in HKD.
- Packs before the three-tier change: USD 5 for 100 credits / 10 edits, and USD 15 for 400 credits / 40 edits. Purchased credits never expire.

## Calculation assumptions

All purchased edits are used, and each completes with one normally billed request. Use approximate conversion rates USD 1 = CNY 6.66 and HKD 7.84, rounded from the linked 2026-11-27 exchange-rate pages. These are analytical reference rates, not guaranteed settlement rates.

For the main payment scenario, assume a standard international card (such as a US/EU-issued card), USD payment converted to HKD settlement, and Hong Kong public standard pricing: 3.4% base + 0.5% international-card surcharge + 2% currency conversion + HKD 2.35 fixed fee. Actual contracted pricing, payment method, currency settlement, and rounding can differ.

Formula: contribution = price in USD - (edits × CNY 0.02 / 6.66) - (price × 5.9% + HKD 2.35 / 7.84).

| Pack | Revenue USD | Edits | Model cost CNY | Model cost USD | Estimated payment fee USD | Contribution USD | Contribution CNY | Contribution margin |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Previous Starter | 5.00 | 10 | 0.20 | 0.0300 | 0.5947 | 4.3752 | 29.14 | 87.50% |
| Previous Pro | 15.00 | 40 | 0.80 | 0.1201 | 1.1847 | 13.6951 | 91.21 | 91.30% |
| Earlier proposed Starter — not active | 5.00 | 20 | 0.40 | 0.0601 | 0.5947 | 4.3452 | 28.94 | 86.90% |
| Earlier proposed Pro — not active | 15.00 | 80 | 1.60 | 0.2402 | 1.1847 | 13.5750 | 90.41 | 90.50% |

This contribution is before hosting, database, storage, free trials, paid acquisition, labour, tax, refunds, disputes, and failures where the provider charges but the app refunds the user. Every free successful edit uses the same model, costing CNY 0.02; 1,000 free successful edits cost CNY 20. Paid edits and unpaid visitors' trial costs must be reconciled separately.

## Approved three-pack offer

The user approved Starter USD 4.99 / 20 edits, Pro USD 9.99 / 100 edits (recommended), and Ultimate USD 29.99 / 400 edits, all one-time with no credit expiration. Each edit remains 10 credits, so the packs contain 200 / 1,000 / 4,000 credits. Using the same assumptions above:

| Pack | Model cost CNY | Estimated payment fee USD | Contribution USD | Contribution margin |
| --- | ---: | ---: | ---: | ---: |
| Starter | 0.40 | 0.5942 | 4.3358 | 86.89% |
| Pro | 2.00 | 0.8892 | 8.8005 | 88.09% |
| Ultimate | 8.00 | 2.0692 | 26.7196 | 89.10% |

## Sources

- [Tuzi model price and route description](https://api.tu-zi.com/pricing?vendor=OpenAI&model=gpt-image-2.5-1k)
- [Tuzi account usage log](https://api.tu-zi.com/console/log) — authenticated read; no private image URLs or identifiers retained here.
- [Stripe Hong Kong standard pricing](https://stripe.com/en-hk/pricing)
- [USD/CNY reference](https://wise.com/gb/currency-converter/usd-to-cny-rate/history/27-11-2026)
- [USD/HKD reference](https://wise.com/gb/currency-converter/usd-to-hkd-rate/history/27-11-2026)
