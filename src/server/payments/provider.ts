import crypto from 'crypto';
import type { PaymentEnvironment } from '../../types/domain.ts';

export interface ProviderRuntimeStatus {
  providerCode: string;
  apiConfigured: boolean;
  publicKeyConfigured: boolean;
  webhookSignatureReady: boolean;
  liveEnvGateEnabled: boolean;
  secretKeyIsTestKey: boolean;
  configuredEnvMode: PaymentEnvironment;
}

export interface CheckoutInitInput {
  txRef: string;
  amountMinor: number;
  minorUnits: number;
  currency: string;
  countryCode: string;
  environment: PaymentEnvironment;
  paymentMethods: string[];
  customerEmail: string;
  customerName: string;
  publicationId: string;
  publicationTitle: string;
  publicationSlug: string;
  buyerUid: string;
  writerUid: string;
  redirectUrl: string;
  checkoutPathPrefix?: string;
  itemKind?: 'publication' | 'vault_campaign' | 'wallet_topup';
}

export interface CheckoutInitOutput {
  checkoutUrl: string;
  mode: 'provider_hosted' | 'test_simulator';
  providerReference?: string | null;
}

export interface VerifyTransactionInput {
  txRef: string;
  providerTransactionId?: string | null;
  expectedAmountMinor: number;
  minorUnits: number;
  expectedCurrency: string;
  environment: PaymentEnvironment;
  simulatedOutcome?: 'successful' | 'failed' | 'cancelled' | 'abandoned';
  simulatedFeeMinor?: number;
}

export interface ProviderVerificationResult {
  verificationSource: 'paystack_api' | 'provider_api' | 'test_simulator';
  status: 'successful' | 'failed' | 'pending' | 'cancelled' | 'abandoned';
  txRef: string;
  providerTransactionId: string | null;
  chargedAmountMinor: number;
  processingFeeMinor: number;
  currency: string;
  failureReason?: string | null;
  rawPayload: Record<string, unknown>;
}

export interface RefundInitInput {
  txRef: string;
  providerTransactionId?: string | null;
  amountMinor: number;
  currency: string;
  reason?: string;
  environment: PaymentEnvironment;
}

export interface RefundInitOutput {
  executedViaApi: boolean;
  providerRefundRef: string | null;
  status: 'processed' | 'pending' | 'manual_required';
  message: string;
  rawPayload?: Record<string, unknown>;
}

export interface ParsedWebhookEvent {
  providerEventId: string;
  eventType: string;
  txRef: string | null;
  providerTransactionId: string | null;
  status: string | null;
  rawPayload: Record<string, unknown>;
}

export interface PaymentProviderAdapter {
  readonly code: string;
  readonly displayName: string;
  getRuntimeStatus(): ProviderRuntimeStatus;
  initializeCheckout(input: CheckoutInitInput): Promise<CheckoutInitOutput>;
  verifyTransaction(input: VerifyTransactionInput): Promise<ProviderVerificationResult>;
  initiateRefund?(input: RefundInitInput): Promise<RefundInitOutput>;
  verifyWebhookSignature(
    headers: Record<string, string | string[] | undefined>,
    rawBody: string | Buffer,
  ): {
    valid: boolean;
    reason?: string;
  };
  parseWebhookPayload(body: unknown): ParsedWebhookEvent;
}

export function minorToMajor(amountMinor: number, minorUnits: number): number {
  const divisor = Math.pow(10, minorUnits);
  return Number((amountMinor / divisor).toFixed(minorUnits));
}

export function majorToMinor(amountMajor: number, minorUnits: number): number {
  const factor = Math.pow(10, minorUnits);
  return Math.round(amountMajor * factor);
}

/**
 * Transparent, auditable revenue split calculator.
 * Keeps gross amount, processing fee, platform commission, taxes, and writer net distinct.
 */
export function calculateFinancialBreakdown(params: {
  grossAmountMinor: number;
  commissionBps: number;
  taxRateBps: number;
  processingFeeMinor: number;
}): {
  grossAmountMinor: number;
  processingFeeMinor: number;
  platformCommissionMinor: number;
  taxAmountMinor: number;
  writerNetMinor: number;
} {
  const gross = Math.max(0, Math.round(params.grossAmountMinor));
  const processingFee = Math.max(0, Math.round(params.processingFeeMinor));
  const platformCommission = Math.max(0, Math.round((gross * params.commissionBps) / 10000));
  const taxAmount = Math.max(0, Math.round((gross * params.taxRateBps) / 10000));
  const writerNet = Math.max(0, gross - processingFee - platformCommission - taxAmount);

  return {
    grossAmountMinor: gross,
    processingFeeMinor: processingFee,
    platformCommissionMinor: platformCommission,
    taxAmountMinor: taxAmount,
    writerNetMinor: writerNet,
  };
}

/**
 * Generates free preview prose for locked paid publications so full paid content
 * is never leaked to unauthorized readers in API responses.
 */
export function buildFreePreviewContent(
  fullContent: string,
  freePreviewPercent = 25,
  customPreviewText?: string | null,
): string {
  if (customPreviewText && customPreviewText.trim().length > 0) {
    return customPreviewText.trim();
  }
  const trimmed = fullContent.trim();
  if (!trimmed) return '';
  const pct = Math.max(10, Math.min(60, Math.round(freePreviewPercent || 25)));
  const paragraphs = trimmed.split(/\n{2,}/).filter((p) => p.trim().length > 0);
  if (paragraphs.length > 1) {
    const keepCount = Math.max(1, Math.min(paragraphs.length - 1, Math.ceil((paragraphs.length * pct) / 100)));
    return paragraphs.slice(0, keepCount).join('\n\n');
  }
  const words = trimmed.split(/\s+/);
  const keepWords = Math.max(20, Math.min(words.length, Math.ceil((words.length * pct) / 100)));
  return words.slice(0, keepWords).join(' ') + (keepWords < words.length ? '…' : '');
}

const RUNTIME_FALLBACK_PAYOUT_KEY = crypto.randomBytes(32);

function getPayoutEncryptionKey(): Buffer {
  const raw = process.env.PAYOUT_ENCRYPTION_KEY?.trim();
  if (raw && raw.length >= 16) {
    return crypto.createHash('sha256').update(raw).digest();
  }
  return RUNTIME_FALLBACK_PAYOUT_KEY;
}

export function encryptPayoutDestination(accountNumber: string): {
  encrypted: string;
  last4: string;
} {
  const clean = accountNumber.replace(/\s+/g, '');
  const last4 = clean.slice(-4).padStart(Math.min(4, clean.length), '*');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getPayoutEncryptionKey(), iv);
  const encryptedBuf = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    encrypted: `${iv.toString('base64')}:${authTag.toString('base64')}:${encryptedBuf.toString('base64')}`,
    last4,
  };
}
