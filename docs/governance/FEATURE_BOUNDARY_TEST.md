# Feature Boundary Test

## Purpose

This document defines the mandatory review questions for any future SierraYai feature proposal.

Its purpose is to preserve SierraYai as a neutral software stack.

Every future feature must first fit within the SierraYai constitution:

- [../../SIERRAYAI_CONSTITUTION.md](/Users/wiardvasen/sierrayai/SIERRAYAI_CONSTITUTION.md)

Only after that constitutional fit is established should the feature be evaluated against the boundary test below.

## Mandatory Questions

Every future feature proposal must answer:

1. Does this feature cause SierraYai to own customer funds?
2. Does this feature cause SierraYai to become principal in a financial transaction?
3. Does this feature perform a regulated financial activity?
4. Can this feature be performed by a licensed partner while SierraYai remains software?
5. Does this feature strengthen SierraYai as orchestration infrastructure?

## Decision Outcomes

### PASS

The feature strengthens SierraYai as software, orchestration, routing, trust, audit, or workflow infrastructure without moving regulated execution into SierraYai.

### REQUIRES REVIEW

The feature may still fit SierraYai’s role, but its wording, workflow, or execution path is close enough to regulated activity that legal, compliance, partner, or governance review is required before implementation.

### REJECT

The feature causes SierraYai to own customer funds, become principal in a financial transaction, or directly perform a regulated financial activity in its own right.

## Escalation Rule

If any answer suggests SierraYai’s role expands beyond software, orchestration, trust, routing, audit, workflow, or compliance-support infrastructure, the feature must be flagged for regulatory and governance review before implementation.

## Example Outcomes

| Feature | Outcome | Reason |
| --- | --- | --- |
| savings dashboard | `PASS` | A read-only visibility surface can strengthen transparency without moving custody or execution into SierraYai. |
| analytics | `PASS` | Analytics strengthens audit and workflow infrastructure if it does not imply fund ownership or regulated execution. |
| partner routing | `REQUIRES REVIEW` | Routing may fit SierraYai’s role, but the feature must clearly keep the partner as the regulated executor where required. |
| transfer workflow demo | `PASS` | A user-facing workflow demo can pass if SierraYai only coordinates status, checks, and audit visibility while banks, wallet providers, and authorized partners perform regulated actions. |
| custody wallet | `REJECT` | A SierraYai custody wallet would move asset control into SierraYai. |
| FX execution | `REJECT` | Direct FX execution would make SierraYai perform a regulated financial activity unless clearly externalized to a licensed or otherwise authorized partner. |
| payout execution | `REJECT` | Direct payout execution would push SierraYai into a regulated money-movement role. |

## Safe Direction by Default

When uncertain:

- preserve neutrality
- keep regulated execution with licensed partners
- keep SierraYai in the software layer
