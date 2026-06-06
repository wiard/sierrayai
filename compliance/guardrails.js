const PAYMENT_MODES = new Set(['disabled', 'demo', 'live']);
const REGULATORY_MODES = new Set(['review_required', 'approved']);
const PARTNER_MODES = new Set(['none', 'licensed_partner']);

function normalizeEnum(value, allowed, fallback) {
  const normalized = String(value || '').trim().toLowerCase();
  return allowed.has(normalized) ? normalized : fallback;
}

function getComplianceConfig(env = process.env) {
  const paymentMode = normalizeEnum(env.SIERRAYAI_PAYMENT_MODE, PAYMENT_MODES, 'demo');
  const regulatoryMode = normalizeEnum(env.REGULATORY_MODE, REGULATORY_MODES, 'review_required');
  const partnerMode = normalizeEnum(env.PARTNER_MODE, PARTNER_MODES, 'none');
  const partnerReference = String(env.LICENSED_PARTNER_REFERENCE || '').trim();
  const partnerName = String(env.LICENSED_PARTNER_NAME || '').trim();
  const compliancePolicyVersion = String(env.COMPLIANCE_POLICY_VERSION || '').trim();

  return {
    paymentMode,
    regulatoryMode,
    partnerMode,
    partnerReference,
    partnerName,
    compliancePolicyVersion,
    liveMoneyEnabled: paymentMode === 'live',
    regulatedServiceActive:
      paymentMode === 'live' && (regulatoryMode === 'approved' || partnerMode === 'licensed_partner'),
    mockOrDemo: paymentMode !== 'live',
  };
}

function validateStartupCompliance(env = process.env) {
  const config = getComplianceConfig(env);
  const issues = [];

  if (String(env.NODE_ENV || '').trim().toLowerCase() === 'production' && config.liveMoneyEnabled) {
    if (!config.compliancePolicyVersion) {
      issues.push('COMPLIANCE_POLICY_VERSION is required for live payment mode.');
    }
    if (config.regulatoryMode !== 'approved' && config.partnerMode !== 'licensed_partner') {
      issues.push('Live payment mode requires REGULATORY_MODE=approved or PARTNER_MODE=licensed_partner.');
    }
    if (config.partnerMode === 'licensed_partner' && !config.partnerReference) {
      issues.push('LICENSED_PARTNER_REFERENCE is required when PARTNER_MODE=licensed_partner.');
    }
    if (config.partnerMode === 'licensed_partner' && !config.partnerName) {
      issues.push('LICENSED_PARTNER_NAME is required when PARTNER_MODE=licensed_partner.');
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    config,
  };
}

function requireFxAuthorization(env = process.env, transfer = {}) {
  const config = getComplianceConfig(env);
  if (config.regulatoryMode !== 'approved' && config.partnerMode !== 'licensed_partner') {
    return { ok: false, code: 'fx_requires_regulatory_approval_or_partner_mode' };
  }
  if (config.partnerMode === 'licensed_partner' && !String(transfer.partnerReference || config.partnerReference || '').trim()) {
    return { ok: false, code: 'fx_requires_partner_reference' };
  }
  return { ok: true };
}

function requirePayoutAuthorization(transfer = {}) {
  if (!String(transfer.partnerReference || '').trim()) {
    return { ok: false, code: 'payout_requires_partner_reference' };
  }
  return { ok: true };
}

function requireTransferFinalization(transfer = {}) {
  if (transfer.kycStatus !== 'approved') {
    return { ok: false, code: 'finalization_requires_kyc_approved' };
  }
  if (transfer.depositConfirmed !== true) {
    return { ok: false, code: 'finalization_requires_deposit_confirmation' };
  }
  if (transfer.fxAuthorized !== true) {
    return { ok: false, code: 'finalization_requires_fx_authorization' };
  }
  if (transfer.payoutConfirmed !== true) {
    return { ok: false, code: 'finalization_requires_payout_confirmation' };
  }
  if (!String(transfer.partnerReference || '').trim()) {
    return { ok: false, code: 'finalization_requires_partner_reference' };
  }
  return { ok: true };
}

function compliancePresentation(env = process.env) {
  const config = getComplianceConfig(env);
  const live = config.regulatedServiceActive;

  return {
    mode: config.paymentMode,
    regulatory_mode: config.regulatoryMode,
    partner_mode: config.partnerMode,
    partner_reference_present: Boolean(config.partnerReference),
    regulated_service_active: live,
    mock_or_demo: !live,
    label: live ? 'regulated_partner_flow' : 'demo_or_software_mode',
    message: live
      ? 'SierraYai is operating only within an approved or licensed-partner structure.'
      : 'SierraYai is operating in software/demo mode. No live regulated USDT-to-Leone service should be inferred.',
  };
}

module.exports = {
  compliancePresentation,
  getComplianceConfig,
  requireFxAuthorization,
  requirePayoutAuthorization,
  requireTransferFinalization,
  validateStartupCompliance,
};
