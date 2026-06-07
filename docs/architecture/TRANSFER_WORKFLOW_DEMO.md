# Transfer Workflow Demo

## Purpose

This document describes a user-facing transfer workflow demo for SierraYai.

It is intended to make the workflow legible without positioning SierraYai as a bank, custodian, FX provider, remittance provider, or payout provider.

This is a software and governance document only.

## Workflow Summary

The demo flow is shown in the web UI as a partner-led sequence:

1. Create Sender
2. Create Receiver
3. Select Receiver
4. Enter Amount
5. Review Partner Checks
6. Continue to Bank
7. Bank Approval
8. Blockchain Confirmation
9. Receiver Wallet Arrival
10. Receiver Local Conversion

## Roles

### SierraYai Software

SierraYai may:

- show workflow steps
- register workflow status
- visualize partner and compliance checks
- display blockchain status updates
- show audit trail and references

### User

The user may:

- create sender information
- create receiver information
- select the receiver
- enter the amount
- continue to the funding bank or payment partner

### Funding Bank / Payment Partner

The funding bank or payment partner may:

- review and approve funding
- provide partner approval status
- operate within its own regulated environment where required

### Wallet Provider / Authorized Partner

The wallet provider or authorized partner may:

- initiate blockchain transfer
- provide transaction reference or blockchain reference
- confirm wallet-side status

### Receiver

The receiver may:

- receive confirmation that value reached the receiver wallet
- use a receiver withdrawal interface
- access local conversion via the receiver's bank or authorized partner

## Safe Naming

Preferred wording:

- Sender
- Receiver
- Receiver wallet
- Funding bank
- Payment partner
- Wallet provider
- Partner approval
- Blockchain confirmation
- Receiver withdrawal interface
- Local conversion via receiver's bank or authorized partner
- SierraYai workflow coordination

Avoid:

- Language implying SierraYai initiates or performs money movement
- Language implying SierraYai holds, controls, or custodies funds
- Language implying SierraYai executes currency exchange
- Language implying SierraYai performs receiver payouts
- Deposit with SierraYai
- SierraYai wallet

## What SierraYai Does

SierraYai is intended to:

- coordinate workflow
- display statuses
- show partner-led checks
- show blockchain status
- preserve audit visibility

## What SierraYai Does Not Do

SierraYai is not intended to:

- hold customer funds
- provide custody
- execute FX
- approve bank funding in its own name
- execute payout
- operate a receiver withdrawal service

## Demo State Machine

- `DRAFT`
- `SENDER_CREATED`
- `RECEIVER_CREATED`
- `RECEIVER_SELECTED`
- `AMOUNT_ENTERED`
- `CHECKS_READY`
- `AWAITING_BANK_AUTHORIZATION`
- `BANK_APPROVED`
- `WALLET_TRANSFER_CREATED`
- `BLOCKCHAIN_SUBMITTED`
- `BLOCKCHAIN_PENDING_CONFIRMATION`
- `BLOCKCHAIN_CONFIRMED`
- `RECEIVER_WALLET_CREDITED`
- `RECEIVER_LOCAL_CONVERSION_AVAILABLE`
- `COMPLETED`

## State Transition Notes

- `BANK_APPROVED` requires bank or partner approval
- `BLOCKCHAIN_CONFIRMED` requires transaction hash or partner blockchain reference
- `RECEIVER_WALLET_CREDITED` requires receiver wallet reference
- `COMPLETED` requires receiver-side local conversion availability or explicit receiver acknowledgement

## Neutral-Stack Compliance Notes

This workflow is only a `PASS` example under SierraYai governance when:

- SierraYai does not own customer funds
- SierraYai does not provide custody
- SierraYai does not execute FX
- SierraYai does not execute payout
- funding, execution, wallet custody, and local conversion are handled by banks, wallet providers, or authorized partners

If those conditions change, the workflow requires regulatory and governance review before implementation.
