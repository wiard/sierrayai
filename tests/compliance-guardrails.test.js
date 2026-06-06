const test = require('node:test');
const assert = require('node:assert/strict');

const {
  compliancePresentation,
  requireFxAuthorization,
  requirePayoutAuthorization,
  requireTransferFinalization,
  validateStartupCompliance,
} = require('../compliance/guardrails');

test('production mode fails without compliance config when live payment mode is enabled', () => {
  const result = validateStartupCompliance({
    NODE_ENV: 'production',
    SIERRAYAI_PAYMENT_MODE: 'live',
    REGULATORY_MODE: 'review_required',
    PARTNER_MODE: 'none',
  });

  assert.equal(result.ok, false);
  assert.match(result.issues.join(' '), /REGULATORY_MODE=approved or PARTNER_MODE=licensed_partner/);
});

test('payout is blocked without partner authorization', () => {
  const result = requirePayoutAuthorization({});
  assert.equal(result.ok, false);
  assert.equal(result.code, 'payout_requires_partner_reference');
});

test('FX is blocked without regulatory approval or licensed partner mode', () => {
  const result = requireFxAuthorization({
    REGULATORY_MODE: 'review_required',
    PARTNER_MODE: 'none',
  }, {});

  assert.equal(result.ok, false);
  assert.equal(result.code, 'fx_requires_regulatory_approval_or_partner_mode');
});

test('finalization is blocked without KYC, deposit confirmation, FX authorization, payout confirmation and partner reference', () => {
  const result = requireTransferFinalization({
    kycStatus: 'pending',
    depositConfirmed: true,
    fxAuthorized: true,
    payoutConfirmed: true,
    partnerReference: 'partner-123',
  });

  assert.equal(result.ok, false);
  assert.equal(result.code, 'finalization_requires_kyc_approved');
});

test('mock mode is never presented as a live regulated service', () => {
  const result = compliancePresentation({
    SIERRAYAI_PAYMENT_MODE: 'demo',
    REGULATORY_MODE: 'review_required',
    PARTNER_MODE: 'none',
  });

  assert.equal(result.mock_or_demo, true);
  assert.equal(result.regulated_service_active, false);
  assert.match(result.message, /No live regulated USDT-to-Leone service should be inferred/);
});
