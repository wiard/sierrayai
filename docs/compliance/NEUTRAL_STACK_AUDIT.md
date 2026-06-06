# Neutral Stack Audit

## Purpose

This document identifies current code and wording that should be reviewed through the SierraYai neutral-stack principle.

It does not assume that these elements are non-compliant.

It highlights where wording, logic, or future extension paths could accidentally push SierraYai closer to a regulated financial role.

## Audit Table

| File | Function / Location | Concern | Recommended Correction |
| --- | --- | --- | --- |
| `public/index.html` | payments section and CTA text | The presence of a payment-specific CTA can be interpreted as a direct financial product surface if surrounding wording becomes too strong. | Keep the payment CTA framed as a partner-routed or separate application path; avoid language implying SierraYai itself executes money movement. |
| `public/index.html` | payment trust statements | Phrases around payment costs and support can drift into user expectations that SierraYai is the operating financial service. | Continue using language such as “through licensed or otherwise permitted routes” and avoid “we send,” “we pay,” or “we exchange.” |
| `views/layout.ejs` | compliance banner | Helpful guardrail, but if removed later the non-regulated framing may become less visible in internal/admin surfaces. | Preserve a clear compliance-mode banner or equivalent product-wide boundary signal. |
| `app.js` | startup compliance validation | Introduces future payment gating logic, which is correct, but also establishes future payment vocabulary in the core app. | Keep these checks guardrail-only; avoid adding live-money execution logic to this repository unless explicitly reviewed. |
| `app.js` | `/api/music-tracks` compliance object | Safe today, but it is currently the only JSON endpoint carrying compliance-mode visibility. | If future APIs are added for partner-linked flows, require the same demo or regulated-mode disclosure by default. |
| `compliance/guardrails.js` | `depositConfirmed`, `fxAuthorized`, `payoutConfirmed` model | The terminology is useful for guardrails, but it models future regulated flow stages. Without discipline, it could grow into a live payment engine. | Keep this module strictly as boundary enforcement and review any expansion toward operational payment execution. |
| `README.md` | repo overview | The repo is correctly positioned as a publishing app, but future additions could blur community and payment stack boundaries. | Preserve explicit wording that SierraYai is primarily software, coordination, and transparency infrastructure. |

## Current Conclusion

The current repository does not appear to implement a live remittance, custody, FX, or payout engine.

The principal neutrality risks are therefore:

- wording drift
- future architectural drift
- expansion of guardrail logic into payment execution logic

## Architectural Recommendation

If payment-related functionality grows, SierraYai should preserve one of these structures:

1. separate payment stack with explicit partner ownership
2. clear service boundary between community app and regulated execution layer
3. hard governance review before any expansion of payment workflow logic
