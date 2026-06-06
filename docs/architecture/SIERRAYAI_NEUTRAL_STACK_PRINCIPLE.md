# SierraYai Neutral Stack Principle

This document is an architectural implementation of the top-level SierraYai constitution:

- [../../SIERRAYAI_CONSTITUTION.md](/Users/wiardvasen/sierrayai/SIERRAYAI_CONSTITUTION.md)

The Neutral Stack Principle should be read as a concrete elaboration of that constitutional layer.

## Status

This document establishes a foundational architectural principle for SierraYai.

It is intended to guide:

- code decisions
- product design
- user experience
- partner integrations
- compliance documentation
- future feature review

This principle is non-negotiable unless future legal analysis, partner structures, and explicit governance review determine otherwise.

## Foundational Principle

SierraYai must always remain a neutral software stack.

This means SierraYai is intended to function as:

- software infrastructure
- orchestration infrastructure
- trust infrastructure
- routing infrastructure
- audit infrastructure
- workflow infrastructure
- compliance-support infrastructure

## Rule 1

SierraYai never owns customer funds.

### Rationale

Ownership or control of customer funds can move SierraYai from software infrastructure toward a regulated financial role.

### Examples

- workflow records that reference partner-held funds
- customer-facing status views that show partner-executed progress
- audit logs linked to partner references

### Non-Examples

- SierraYai-hosted balances presented as customer money
- SierraYai deposit accounts
- SierraYai-controlled value pools

### Future Development Implication

Any feature that suggests SierraYai holds, stores, safeguards, or controls customer value must be escalated for regulatory and governance review before implementation.

## Rule 2

SierraYai never becomes principal in a financial transaction.

### Rationale

If SierraYai becomes the party executing, promising, or standing behind a financial transfer, the platform may no longer be operating as neutral software.

### Examples

- partner-routed workflows where SierraYai records who executed the regulated step
- software interfaces that show the responsible licensed or otherwise authorized counterparty

### Non-Examples

- SierraYai acting as merchant-of-record
- SierraYai promising delivery of payout in its own name
- SierraYai setting or guaranteeing exchange outcomes as principal

### Future Development Implication

All live value-transfer flows must identify the customer as asset owner and the partner as regulated executor where required. SierraYai may coordinate the workflow, but not become the acting financial principal.

## Rule 3

SierraYai never performs regulated financial activity unless performed by a licensed or otherwise authorized partner.

### Rationale

Custody, FX, settlement, payout execution, and similar regulated activities must remain attributable to the entity legally permitted to perform them.

### Examples

- partner-executed payout
- partner-owned FX authorization
- partner-owned KYC and AML decisioning

### Non-Examples

- SierraYai-executed payout
- SierraYai-owned settlement
- SierraYai-performed custody
- SierraYai-operated money transmission

### Future Development Implication

Features that require regulated execution must either:

- remain outside SierraYai, or
- clearly identify the licensed or otherwise authorized partner responsible for the regulated step

## What SierraYai Is

SierraYai is intended to be:

- a software platform
- an interface layer
- a coordination layer
- an audit and transparency layer
- an integration layer
- a workflow enforcement layer

## What SierraYai Is Not

SierraYai is not intended to be:

- a bank
- a money transmitter
- a foreign exchange dealer
- a remittance company acting as principal
- a deposit-taking institution
- a custodian of customer assets
- an e-money issuer
- a stablecoin issuer
- a payout provider
- a regulated financial institution

Unless future legal analysis, licensing, or partner-led structures explicitly and intentionally alter that role.

## Why Neutrality Is Required

Neutrality is required to preserve:

- legal clarity
- partner compatibility
- regulator readability
- auditable responsibility boundaries
- product discipline

If SierraYai drifts from software infrastructure into regulated financial execution, the platform may trigger additional licensing, compliance, consumer protection, and operational obligations.

## Separation of Responsibilities

SierraYai should remain responsible for:

- interfaces
- orchestration
- workflow state
- transaction visibility
- audit records
- compliance evidence support
- partner integration support

Licensed or otherwise authorized partners should remain responsible where required for:

- custody
- settlement
- FX execution
- payout execution
- KYC decisions
- AML decisions
- sanctions and PEP screening
- suspicious activity reporting
- regulatory reporting

Customers should remain the party who:

- own assets
- authorize actions
- choose to engage with partner-executed flows

## Relationship with Licensed Partners

SierraYai is intended to support partner-led financial execution rather than replace it.

Where regulated functions are required, SierraYai should:

- identify the responsible partner
- record partner references
- preserve auditability
- avoid implying SierraYai is acting as principal

## Technical Enforcement Mechanisms

SierraYai should be designed to enforce neutrality through software controls such as:

- explicit mock or demo mode labeling
- no live payment activation without compliance configuration
- no payout route without partner identifier
- no FX route without partner or approval source
- no transfer finalization without workflow evidence
- no UI wording that implies SierraYai holds, exchanges, or pays out customer money

## Compliance Boundaries

Compliance controls should support neutrality by ensuring:

- regulated activities remain attributable to licensed or otherwise authorized parties
- SierraYai records workflow completion without becoming the legal actor by default
- all live-money claims remain subordinate to partner and legal confirmation

## Future Feature Evaluation Framework

Every future feature should be evaluated against the following question:

Does this feature keep SierraYai within software, orchestration, trust, routing, audit, workflow, or compliance-support infrastructure?

If the answer is uncertain, the feature should be flagged for legal and governance review before implementation.
