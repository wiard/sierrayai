# Neutral Stack Language Audit

## Purpose

This audit identifies language in the repository that could, if left unchecked or strengthened later, imply that SierraYai performs regulated financial activity itself.

This is a wording and architectural-drift audit, not a legal conclusion.

## Findings

| File | Location | Issue | Recommended Wording |
| --- | --- | --- | --- |
| `public/index.html` | hero CTA and payments section | The presence of a dedicated payments CTA can be read as a direct financial product entrypoint if the surrounding language becomes stronger over time. | Keep framing such as “Payments when needed” and “separate payment application,” and add partner-led wording wherever live execution could be inferred. |
| `public/index.html` | `payment-trust` copy | Phrases about conversion or payout can create the impression that SierraYai itself performs those actions. | Prefer “executed through partner,” “routed through partner,” and “requires licensed partner review.” |
| `views/layout.ejs` | compliance banner | If the banner is removed later, operator/admin surfaces may lose a visible neutrality reminder. | Preserve an always-visible software-mode or partner-led compliance boundary notice. |
| `app.js` | startup compliance guardrails | The app now contains future payment vocabulary, which is acceptable as a guardrail but could drift into operational logic. | Keep payment-related checks as blocking conditions only; do not let the core app become a transaction engine. |
| `compliance/guardrails.js` | transfer stage names | Terms such as `depositConfirmed`, `fxAuthorized`, and `payoutConfirmed` model a regulated workflow and could later be mistaken for a live execution engine. | Keep these as abstract compliance gates and require partner references or approval sources for any future implementation. |
| `README.md` | repo overview and governance note | The repo is correctly described as a publishing app, but any future product-summary drift could blur community and payment boundaries. | Retain explicit wording that SierraYai is primarily software, orchestration, trust, and transparency infrastructure. |

## Current Conclusion

No current finding indicates that this repository already implements live custody, settlement, FX execution, or payout execution.

The main neutrality risks are:

- wording drift
- future architectural drift
- guardrail logic expanding into live financial execution

## Recommendation

Whenever payment-adjacent copy is added, review it against the following wording rule:

- avoid: “we hold your money,” “we exchange your money,” “we pay the recipient”
- prefer: “processed through partner,” “executed through partner,” “routed through partner,” “facilitated through partner”
