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
