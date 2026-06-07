const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  canAdvanceTransferDemoState,
  compliancePresentation,
  requireFxAuthorization,
  requirePayoutAuthorization,
  requireTransferFinalization,
  TRANSFER_DEMO_STATES,
  validateStartupCompliance,
} = require('../compliance/guardrails');

const landingHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
const partnerEcosystemHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'partner-ecosystem.html'), 'utf8');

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

test('transfer demo CTA does not present SierraYai as the sender', () => {
  assert.doesNotMatch(landingHtml, /Send money with SierraYai/i);
  assert.match(landingHtml, /Continue to your bank|Authorize with funding partner/);
});

test('landing page contains a neutral-stack workflow disclaimer', () => {
  assert.match(
    landingHtml,
    /This is a software workflow demo\. SierraYai does not hold funds, execute FX, provide custody, or perform payouts\./
  );
});

test('state machine cannot reach BANK_APPROVED without bank or partner approval', () => {
  const result = canAdvanceTransferDemoState('AWAITING_BANK_AUTHORIZATION', 'BANK_APPROVED', {});
  assert.equal(result.ok, false);
  assert.equal(result.code, 'bank_approval_requires_partner_or_bank_approval');
});

test('state machine cannot reach BLOCKCHAIN_CONFIRMED without a transaction or partner blockchain reference', () => {
  const result = canAdvanceTransferDemoState('BLOCKCHAIN_PENDING_CONFIRMATION', 'BLOCKCHAIN_CONFIRMED', {});
  assert.equal(result.ok, false);
  assert.equal(result.code, 'blockchain_confirmation_requires_reference');
});

test('state machine cannot reach RECEIVER_WALLET_CREDITED without a receiver wallet reference', () => {
  const result = canAdvanceTransferDemoState('BLOCKCHAIN_CONFIRMED', 'RECEIVER_WALLET_CREDITED', {});
  assert.equal(result.ok, false);
  assert.equal(result.code, 'receiver_wallet_credit_requires_wallet_reference');
});

test('state machine cannot reach COMPLETED without receiver-side local conversion availability or acknowledgement', () => {
  const result = canAdvanceTransferDemoState('RECEIVER_LOCAL_CONVERSION_AVAILABLE', 'COMPLETED', {});
  assert.equal(result.ok, false);
  assert.equal(result.code, 'completion_requires_receiver_conversion_or_acknowledgement');
});

test('state machine defines the expected neutral workflow order', () => {
  assert.deepEqual(TRANSFER_DEMO_STATES, [
    'DRAFT',
    'SENDER_CREATED',
    'RECEIVER_CREATED',
    'RECEIVER_SELECTED',
    'AMOUNT_ENTERED',
    'CHECKS_READY',
    'AWAITING_BANK_AUTHORIZATION',
    'BANK_APPROVED',
    'WALLET_TRANSFER_CREATED',
    'BLOCKCHAIN_SUBMITTED',
    'BLOCKCHAIN_PENDING_CONFIRMATION',
    'BLOCKCHAIN_CONFIRMED',
    'RECEIVER_WALLET_CREDITED',
    'RECEIVER_LOCAL_CONVERSION_AVAILABLE',
    'COMPLETED',
  ]);
});

test('UI text does not suggest SierraYai holds funds, executes FX, or performs payout', () => {
  assert.doesNotMatch(landingHtml, /SierraYai holds funds/i);
  assert.doesNotMatch(landingHtml, /SierraYai exchanges currency/i);
  assert.doesNotMatch(landingHtml, /SierraYai pays receiver/i);
  assert.match(landingHtml, /executed through licensed partners|licensed partner|authorized partner/i);
});

test('partner ecosystem page presents future services as partner-enabled rather than current SierraYai services', () => {
  assert.match(partnerEcosystemHtml, /Future partner-enabled services/i);
  assert.match(partnerEcosystemHtml, /These services are not currently offered by SierraYai/i);
  assert.match(partnerEcosystemHtml, /Future Partner Service/i);
});

test('partner ecosystem page does not claim SierraYai provides savings, loans, insurance, or payout services itself', () => {
  assert.doesNotMatch(partnerEcosystemHtml, /SierraYai savings/i);
  assert.doesNotMatch(partnerEcosystemHtml, /SierraYai loans/i);
  assert.doesNotMatch(partnerEcosystemHtml, /SierraYai insurance/i);
  assert.doesNotMatch(partnerEcosystemHtml, /SierraYai pays out/i);
  assert.match(partnerEcosystemHtml, /licensed, authorized, or participating partners/i);
});
