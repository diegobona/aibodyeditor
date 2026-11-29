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

## 50% contribution-margin calculation — 2026-11-29, proposal only

Rechecked Tuzi's authenticated CNY/recharge pricing view in Edge: Tier 2 default group still displays CNY 0.02 per request. Rechecked Stripe Hong Kong public pricing: 3.4% + HKD 2.35 (or USD 0.30 for USD settlement), plus 0.5% for international cards and 2% only if currency conversion is required. Actual settlement and contracted fees have not been independently established. Retain the previous reference FX assumptions USD/CNY 6.66 and USD/HKD 7.84, not a new live FX quote.

At 50% contribution margin, USD price = (edit count × 0.02 / 6.66 + 2.35 / 7.84) / (1 - 0.059 - 0.50). This assumes every purchased edit is used once and excludes free-user usage and other operating costs. It is not a 50% net-profit calculation.

| Edits | Current USD price | Exact 50% threshold USD | Possible retail USD price | Contribution USD | Contribution margin |
| --- | ---: | ---: | ---: | ---: | ---: |
| 20 | 4.99 | 0.8159 | 0.99 | 0.5718 | 57.76% |
| 100 | 9.99 | 1.3606 | 1.49 | 0.8020 | 53.83% |
| 400 | 29.99 | 3.4035 | 3.49 | 1.7831 | 51.09% |

Free usage matters: an illustrative 100 free edits per paying order adds CNY 2 (USD 0.3003), reducing the proposed USD 1.49 / 100-edit contribution margin to about 33.7%, before fixed overhead or acquisition. This is a scenario, not a measured conversion rate.

Current PostHog instrumentation permits only page views/leaves; it cannot attribute zero sales to price versus upload, result quality, latency, purchase clicks or checkout abandonment. No user counts, live conversion rates or new payment attempts were measured in this analysis. No website or Stripe price was changed.

## Approved revision — 2026-11-29, released

The user rejected both lower-price and very-high-quantity proposals and selected USD 4.99 / 50 edits, USD 9.99 / 150 edits (recommended), and USD 19.99 / 400 edits. The corresponding credit grants are 500 / 1,500 / 4,000; all remain nonexpiring. After local verification and explicit deployment authorization, the live Stripe prices and website were updated together as Worker version `ff5ae65a-adb9-4b5a-8cba-f8e8d54af35f`.

Under the same model/FX/payment-fee assumptions above, contributions are USD 4.2457 (85.08%), USD 8.6504 (86.59%), and USD 17.3096 (86.59%). These are before free trials and operating costs; the latest explicit package selection supersedes the earlier 50% contribution target.

## Proposed 4K model and 10 / 50 / 200-edit packs — 2026-11-29, analysis only

Read the user's exact [Tuzi model page](https://api.tu-zi.com/pricing?tag=%E7%94%9F%E5%9B%BE&search=gpt&model=gpt-image-2.5) in their signed-in Microsoft Edge session. With CNY, recharge pricing and Tier 2 selected, the expanded default-group table lists **4K at CNY 0.21 per request**, 2K at 0.12 and 1K/default at 0.028. The 4K billing rule matches `generationConfig.imageConfig.imageSize = 4K`, `quality = 4K`, or `size = 4K`. These are published billing selectors, not a verified image-edit integration contract. No paid request was made. The model description identifies it as a multi-channel routing alias, not a fixed official OpenAI model; it also says the Codex group and `-1k` alias are limited to 1.5K output. A 4K size setting does not independently establish the highest upstream image quality.

Rechecked [Stripe Hong Kong public pricing](https://stripe.com/en-hk/pricing): standard card processing is 3.4% + HKD 2.35 (or USD 0.30 for USD settlement), plus 0.5% for international cards and 2% only where currency conversion is required. The table retains the earlier analytical FX assumptions USD 1 = CNY 6.66 / HKD 7.84, not a fresh exchange-rate quote. It assumes international cards and conversion, hence 5.9% + HKD 2.35 per order; the account's actual contracted fees and settlement route remain unverified.

User's proposed packs are USD 3.99 / 10 edits, USD 8.99 / 50 edits and USD 18.99 / 200 edits. Assume every included edit is used, one normally billed 4K request per edit, with no extra retries. Contribution = price - edits * 0.21 / 6.66 - (price * 0.059 + 2.35 / 7.84).

| Proposed pack | API CNY | API USD | Estimated Stripe USD | Contribution USD | Contribution CNY | Contribution margin |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| $3.99 / 10 edits | 2.10 | 0.3153 | 0.5352 | 3.1395 | 20.91 | 78.68% |
| $8.99 / 50 edits | 10.50 | 1.5766 | 0.8302 | 6.5833 | 43.84 | 73.23% |
| $18.99 / 200 edits | 42.00 | 6.3063 | 1.4202 | 11.2635 | 75.02 | 59.31% |

This is contribution after API and payment costs, not net profit. It excludes free users, hosting, storage, acquisition, labour, taxes, refunds/disputes and billed provider failures. If the locally configured 30-credit welcome grant uses 4K, its three edits cost CNY 0.63 per fully used grant; including the separate guest edit costs CNY 0.84 per user who uses all four. These costs occur per eligible user, not per purchase, and nonpaying users' free usage must also be allocated. Deducting only the purchaser's own four free edits gives first-order margins of 75.52%, 71.83% and 58.65%.

At the proposed highest tier, the 50% contribution threshold permits CNY 0.2689 per API request before free usage/other costs. At CNY 0.25 the margin is 52.99%; at CNY 0.30 it is 45.08%.

The source still uses `gpt-image-2.5-1k`, and this calculation did not change any model, pack configuration, Stripe catalog or deployment. A future 4K migration needs to confirm the image-edit endpoint/parameters and output dimensions, plus review the current 10 MB output-file cap. The research tab was closed.

### References

- [Tuzi model price and route description](https://api.tu-zi.com/pricing?vendor=OpenAI&model=gpt-image-2.5-1k)
- [Tuzi account usage log](https://api.tu-zi.com/console/log) — authenticated read; no private image URLs or identifiers retained here.
- [Stripe Hong Kong standard pricing](https://stripe.com/en-hk/pricing)
- [USD/CNY reference](https://wise.com/gb/currency-converter/usd-to-cny-rate/history/27-11-2026)
- [USD/HKD reference](https://wise.com/gb/currency-converter/usd-to-hkd-rate/history/27-11-2026)
