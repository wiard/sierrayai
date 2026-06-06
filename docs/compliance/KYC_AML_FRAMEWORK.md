# KYC and AML Framework

## Purpose

This document describes a future-facing KYC and AML control model intended to support SierraYai payment readiness.

It is a technical and governance framework only.

It requires legal confirmation and licensed partner review before operational use.

## Identity Verification Lifecycle

1. User initiation
   - user begins a regulated payment or payout flow

2. Identity collection
   - required identity attributes are collected
   - collection scope should remain proportionate to the intended service

3. Identity verification
   - submitted identity information is checked against approved verification methods

4. Risk assessment
   - the user and transaction are scored for risk

5. Approval or escalation
   - low-risk cases proceed
   - higher-risk cases move to manual review

6. Ongoing review
   - records remain available for periodic refresh, re-attestation, or partner review

## KYC Attestations

SierraYai should be designed to support future KYC attestations such as:

- identity captured
- identity verified
- document type recorded
- verification source recorded
- verification timestamp recorded
- operator or partner action recorded

These attestations are intended to support auditability rather than replace legal onboarding requirements.

## AML Screening

Future AML controls should be designed to support:

- customer screening at onboarding
- transaction screening before payout
- event logging for review decisions
- escalation to manual review

## Sanctions Screening

The platform should be designed to support sanctions screening through:

- screening checkpoints before regulated money movement
- versioned screening result records
- partner or vendor provenance for screening decisions
- explicit hold or reject states

## PEP Screening

The platform should be designed to support screening for politically exposed persons through:

- flagging elevated-risk users
- requiring enhanced review where necessary
- preserving rationale and operator actions in audit logs

## Transaction Monitoring

Future transaction monitoring should be designed to support:

- amount thresholds
- velocity checks
- anomaly checks
- destination risk checks
- source-of-funds review triggers

The design goal is explainability, not opaque scoring.

## Risk Scoring

Risk scoring should be designed to combine:

- user risk
- transaction risk
- geography risk
- partner risk
- operational anomaly signals

Scores should remain reviewable and attributable.

## Manual Review

A future manual review layer should be designed to support:

- case creation
- reviewer assignment
- decision notes
- supporting evidence links
- approve, reject, or escalate outcomes

## Audit Logging

All future KYC and AML controls should be designed to preserve:

- who reviewed
- what was checked
- what result was returned
- what decision was made
- when the action occurred

## Mapping to SierraYai Concepts

### Identity Truth

The authoritative identity record intended to support later verification and audit review.

### Risk Engine

The future scoring and flagging layer intended to support transaction and user risk evaluation.

### Compliance Review

The human review layer intended to handle escalations, exceptions, and partner-facing evidence requests.

### Legal Readiness

The design and documentation posture intended to support future regulator and counsel review.

### Partner Attestations

Structured records from partners confirming:

- onboarding completion
- screening completion
- settlement acceptance
- reporting or reconciliation actions
