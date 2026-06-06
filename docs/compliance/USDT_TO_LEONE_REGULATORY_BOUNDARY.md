# USDT to Leone Regulatory Boundary

## Purpose

This document explains the intended regulatory boundary for any future SierraYai-supported USDT-to-Sierra Leone Leone value transfer flow.

It is a technical and governance document only.

It is not legal advice.

All conclusions require legal confirmation, regulator interpretation, and licensed partner review.

## What SierraYai Does

SierraYai is intended to provide:

- software orchestration
- user-facing interfaces
- trusted record keeping
- audit trails
- transaction visibility
- integration support
- compliance evidence support
- partner-linked workflow coordination

## What SierraYai Does Not Do

SierraYai is not intended to:

- receive USDT as a regulated financial service in its own right
- independently convert USDT to Sierra Leone Leone
- hold customer funds
- custody customer assets
- offer FX without approval or licensed partner coverage
- execute payouts without a licensed or otherwise permitted partner
- bypass KYC, AML, sanctions, or audit requirements

## Activities That Require Permission or Partner Coverage

The following activities may require licensing, registration, approval, or execution through a licensed partner:

- accepting or processing customer value for remittance purposes
- crypto-to-fiat conversion
- fiat-to-mobile-money conversion
- stored value operation
- payout execution
- settlement
- custody
- customer-facing regulated financial decision making

All such activities require legal confirmation.

## Questions for the Regulator

- Under what structure may SierraYai support a USDT-to-Leone flow while remaining a software provider?
- Which parts of the flow must remain with licensed entities?
- Does wallet ownership verification create regulated obligations?
- At what point does technical orchestration become regulated money transmission?
- What additional controls apply where crypto exists upstream of local payout?

## Required Partner Roles

Depending on the approved structure, future partner roles may include:

- licensed KYC owner
- licensed AML and sanctions screening owner
- entity-of-record
- settlement owner
- custody owner
- payout execution owner
- regulatory reporting owner

## Technical Controls Enforced by Software

SierraYai is intended to enforce the following technical controls:

- no live USDT-to-Leone mode without `REGULATORY_MODE=approved` or `PARTNER_MODE=licensed_partner`
- no payout path without partner reference
- no finalization without:
  - KYC approval
  - deposit confirmation
  - FX authorization
  - payout confirmation
- mock and demo modes are explicitly labeled in API responses and UI
- production live-money activation is blocked if compliance configuration is incomplete
