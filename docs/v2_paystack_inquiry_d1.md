# EventSocial V2: Paystack Inquiry (D1) and Open Decisions Register

> **Phase**: Phase 0 - Stability and Audit (Week 1, Day 1)
> **Owner**: Sanaullah (Tech Lead)
> **Status**: Inquiry prepared and tracking started (awaiting written Paystack confirmation)
> **Reference**: [docs/v2_implementation_plan.md](v2_implementation_plan.md)

## 1. Paystack Written Confirmation Checklist (Decision D1)

No production money code goes live until Paystack confirms these items in writing (or Product Owner records an explicit risk acceptance). Development proceeds in Paystack test mode behind feature flags.

- [ ] **Fee schedule (NGN)**: exact percentage rate, flat fee, flat-fee waiver threshold, and per-transaction cap for local cards, transfers, and USSD.
- [ ] **Fee schedule (USD)**: exact rates, caps, minimum amounts, and whether USD requires separate merchant approval.
- [ ] **Subaccount split mode**: confirm `bearer` semantics (`account` vs `subaccount` vs `all` vs `all-proportional`) and how `transaction_charge` interacts with the 2% EventSocial platform fee.
- [ ] **Attendee-borne processing fee**: confirm whether passing grossed-up total with `bearer` keeps organizer proceeds equal to `subtotal - platform_fee` across capped and uncapped orders.
- [ ] **Settlement window**: confirm actual settlement timing (T+1 vs cleared-funds window) and clarify how settlement status is exposed via API or webhooks.
- [ ] **Refund mechanics**: confirm full and partial refund behavior on split transactions, who pays the refund reversal, whether processing fees are returned, and API error codes for insufficient organizer balance.
- [ ] **Subaccount verification**: confirm KYC/bank verification requirements and webhook or polling events for organizer subaccount suspension or revocation.
- [ ] **Webhook contract**: confirm exact event names, `x-paystack-signature` HMAC SHA-512 header behavior, retry schedule, and idempotency field for deduplication.

## 2. Open Decisions Register (D1 to D7)

| ID | Decision Needed | Current Plan Default | Owner | Status | Gate |
| :-- | :-- | :-- | :-- | :-- | :-- |
| D1 | Paystack confirmation of subaccount split, fee bearer mapping, settlement window, refund mechanics, and USD support | Blocks Phase B go-live, not test-mode development | Product owner (facilitated by Sanaullah) | In progress (inquiry checklist ready) | Before Phase B production enablement |
| D2 | Whether platform fee is waived on zero-price tickets inside a paid event | Zero-price tickets are free tickets, no fee, no payment | Product owner | Open (default active) | Before Phase A Week 2 Day 2 |
| D3 | Platform fee treatment on refund | Refunded proportionally; stored per refund row | Product owner | Open (default active) | Before Phase C Week 4 Day 3 |
| D4 | VAT treatment of the 2% platform fee | `tax_minor` column defaults to `0` | Finance | Open (default active) | Before Phase B go-live |
| D5 | Refund funding when organizer is already settled with insufficient balance | Refund stays `pending_funds`, organizer notified, EventSocial does not fund it | Product owner | Open (default active) | Before Phase C Week 4 Day 3 |
| D6 | Email provider for ticket/order confirmations | In-app and push first, email behind configured provider | Sanaullah (Tech Lead) | Open (default active) | Before Phase B Week 3 Day 3 |
| D7 | Checkout inventory reservation hold time | 15 minutes | Product owner | Open (default active) | Before Phase A Week 2 Day 2 |
