# Compliance Guardrail Implementation Report

## Purpose

This report summarizes the conservative compliance guardrails added to the SierraYai codebase and documentation.

## Adjusted Files

- `app.js`
- `package.json`
- `README.md`
- `views/layout.ejs`
- `public/index.html`
- `public/landing.css`
- `public/styles.css`
- `compliance/guardrails.js`
- `tests/compliance-guardrails.test.js`
- `docs/compliance/USDT_TO_LEONE_REGULATORY_BOUNDARY.md`
- `docs/compliance/REGULATOR_POSITION_PAPER_DRAFT.md`

## Added Guardrails

- startup validation for future live payment activation
- no live payment mode without:
  - `REGULATORY_MODE=approved`
  - or `PARTNER_MODE=licensed_partner`
- no payout authorization without partner reference
- no FX authorization without regulatory approval or licensed-partner mode
- no transfer finalization without:
  - KYC approval
  - deposit confirmation
  - FX authorization
  - payout confirmation
  - partner reference
- explicit demo/software-mode presentation in UI
- explicit demo/software-mode presentation in JSON API output
- compliance mode headers added to responses

## Remaining Legal Open Points

- whether SierraYai may legally remain a software provider in the intended Sierra Leone model
- whether wallet ownership verification creates regulated obligations
- whether crypto adjacency changes licensing expectations
- which legal entity must act as entity-of-record
- who legally owns AML and suspicious activity reporting

## Recommended Questions for the Bank of Sierra Leone

- Can SierraYai remain a software provider in a partner-led USDT-to-Leone flow?
- Which functions must legally remain with licensed entities?
- Does technical orchestration of crypto-funded payout create licensing obligations?
- What controls are required before any pilot is considered?
- What reporting, disclosure, and consumer protection conditions would apply?

## Risks Not Fully Covered by Technical Controls

- legal classification risk
- partner contract risk
- regulator interpretation risk
- cross-border data handling obligations
- tax and reporting obligations
- operational liability allocation between SierraYai and partners

## Implementation Note

The current SierraYai repository does not contain a live remittance engine.

These guardrails are therefore designed to prevent future overreach and to ensure that any later payment-related expansion remains explicitly blocked or labeled until legally supported.
