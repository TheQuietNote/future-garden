import crypto from 'crypto';
import { AppError } from '../../db/shared.ts';
import type {
  CheckoutInitInput,
  CheckoutInitOutput,
  ParsedWebhookEvent,
  PaymentProviderAdapter,
  ProviderRuntimeStatus,
  ProviderVerificationResult,
  RefundInitInput,
  RefundInitOutput,
  VerifyTransactionInput,
} from './provider.ts';

const PAYSTACK_BASE_URL = 'https://api.paystack.co';

/**
 * Currencies officially supported by Paystack among Future Garden's launch markets.
 * - NGN: Nigeria (generally available)
 * - GHS: Ghana (generally available, requires Ghana-registered Paystack account)
 * - KES: Kenya (generally available, requires Kenya-registered Paystack account)
 * Note: RWF (Rwanda) is NOT generally available on Paystack (private beta / waitlist only)
 * and MUST NOT be routed to Paystack checkout.
 */
const PAYSTACK_SUPPORTED_LAUNCH_CURRENCIES = new Set(['NGN', 'GHS', 'KES']);

/**
 * Maps internal payment method identifiers to official Paystack `channels` values:
 * card | bank | ussd | qr | mobile_money | bank_transfer | eft
 */
function mapMethodsToPaystackChannels(methods: string[]): string[] {
  const map: Record<string, string> = {
    card: 'card',
    bank_transfer: 'bank_transfer',
    bank: 'bank',
    ussd: 'ussd',
    qr: 'qr',
    mobile_money: 'mobile_money',
    mobile_money_ghana: 'mobile_money',
    mpesa: 'mobile_money',
    eft: 'eft',
  };
  const resolved = methods
    .map((m) => map[m.toLowerCase()])
    .filter((v): v is string => Boolean(v));
  return resolved.length > 0 ? Array.from(new Set(resolved)) : ['card'];
}

export class PaystackPaymentProvider implements PaymentProviderAdapter {
  readonly code = 'paystack';
  readonly displayName = 'Paystack';

  getRuntimeStatus(): ProviderRuntimeStatus {
    const secretKey = (process.env.PAYSTACK_SECRET_KEY ?? '').trim();
    const publicKey = (process.env.PAYSTACK_PUBLIC_KEY ?? '').trim();
    const liveGate = (process.env.ALLOW_LIVE_PAYMENTS ?? 'false').trim().toLowerCase() === 'true';
    const envMode =
      (process.env.PAYMENT_ENVIRONMENT ?? 'test').trim().toLowerCase() === 'live' && liveGate
        ? 'live'
        : 'test';

    const apiConfigured =
      secretKey.length > 10 &&
      !secretKey.includes('MY_PAYSTACK') &&
      !secretKey.includes('YOUR_');
    const publicKeyConfigured =
      publicKey.length > 10 &&
      !publicKey.includes('MY_PAYSTACK') &&
      !publicKey.includes('YOUR_');

    // Paystack secret keys use sk_test_... for Test Mode and sk_live_... for Live Mode.
    // Paystack signs webhooks with HMAC-SHA512 using PAYSTACK_SECRET_KEY directly (no separate secret env var).
    const secretKeyIsTestKey = !secretKey.startsWith('sk_live_');

    return {
      providerCode: this.code,
      apiConfigured,
      publicKeyConfigured,
      webhookSignatureReady: apiConfigured,
      liveEnvGateEnabled: liveGate,
      secretKeyIsTestKey,
      configuredEnvMode: envMode,
    };
  }

  async initializeCheckout(input: CheckoutInitInput): Promise<CheckoutInitOutput> {
    const status = this.getRuntimeStatus();
    const secretKey = (process.env.PAYSTACK_SECRET_KEY ?? '').trim();
    const currency = input.currency.trim().toUpperCase();

    if (!PAYSTACK_SUPPORTED_LAUNCH_CURRENCIES.has(currency)) {
      throw new AppError(
        400,
        `Paystack does not generally support ${currency} checkout. Assign an additional payment provider for ${input.countryCode} before enabling paid checkout.`,
      );
    }

    if (input.environment === 'live') {
      if (!status.liveEnvGateEnabled) {
        throw new AppError(
          403,
          'Live payments are disabled by server configuration (ALLOW_LIVE_PAYMENTS=false).',
        );
      }
      if (!status.apiConfigured || status.secretKeyIsTestKey) {
        throw new AppError(
          503,
          'Live Paystack secret key (sk_live_...) is not configured. Live payments cannot be started.',
        );
      }
    }

    // Official Paystack Initialize Transaction API: POST /transaction/initialize
    // Paystack expects amounts in currency subunits (kobo for NGN, pesewas for GHS, cents for KES).
    if (status.apiConfigured) {
      const response = await fetch(`${PAYSTACK_BASE_URL}/transaction/initialize`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: input.customerEmail,
          amount: Math.round(input.amountMinor),
          currency,
          reference: input.txRef,
          callback_url: input.redirectUrl,
          channels: mapMethodsToPaystackChannels(input.paymentMethods),
          metadata: {
            item_kind: input.itemKind ?? 'publication',
            publication_id: input.publicationId,
            publication_title: input.publicationTitle,
            publication_slug: input.publicationSlug,
            buyer_uid: input.buyerUid,
            writer_uid: input.writerUid,
            country_code: input.countryCode,
            environment: input.environment,
            custom_fields: [
              {
                display_name:
                  input.itemKind === 'vault_campaign'
                    ? 'Book Vault Campaign'
                    : input.itemKind === 'wallet_topup'
                      ? 'Reader Wallet Top-Up'
                      : 'Publication',
                variable_name: 'item_title',
                value: input.publicationTitle,
              },
              {
                display_name: input.itemKind === 'vault_campaign' ? 'Supporter' : 'Reader',
                variable_name: 'customer_name',
                value: input.customerName,
              },
            ],
          },
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        status?: boolean;
        message?: string;
        data?: {
          authorization_url?: string;
          access_code?: string;
          reference?: string;
        };
      };

      if (!response.ok || payload.status !== true || !payload.data?.authorization_url) {
        throw new AppError(
          502,
          payload.message || 'Paystack could not initialize the checkout session.',
        );
      }

      return {
        checkoutUrl: payload.data.authorization_url,
        mode: 'provider_hosted',
        providerReference: payload.data.access_code ?? payload.data.reference ?? input.txRef,
      };
    }

    // In TEST mode when PAYSTACK_SECRET_KEY is not configured yet, route to the explicit
    // Paystack Test-Mode Simulator screen (strictly blocked whenever environment === 'live').
    const pathPrefix = input.checkoutPathPrefix || 'checkout';
    return {
      checkoutUrl: `#/${pathPrefix}/${encodeURIComponent(input.txRef)}`,
      mode: 'test_simulator',
      providerReference: null,
    };
  }

  async verifyTransaction(input: VerifyTransactionInput): Promise<ProviderVerificationResult> {
    const status = this.getRuntimeStatus();
    const secretKey = (process.env.PAYSTACK_SECRET_KEY ?? '').trim();

    if (input.environment === 'live' && input.simulatedOutcome) {
      throw new AppError(403, 'Test-mode simulation is strictly forbidden for live transactions.');
    }

    // Official Paystack Verify Transaction API: GET /transaction/verify/:reference
    if (status.apiConfigured && !input.simulatedOutcome) {
      const response = await fetch(
        `${PAYSTACK_BASE_URL}/transaction/verify/${encodeURIComponent(input.txRef)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${secretKey}`,
            'Content-Type': 'application/json',
          },
        },
      );

      const payload = (await response.json().catch(() => ({}))) as {
        status?: boolean;
        message?: string;
        data?: {
          id?: number | string;
          reference?: string;
          status?: string;
          amount?: number;
          fees?: number | null;
          currency?: string;
          gateway_response?: string;
        };
      };

      if (!response.ok || payload.status !== true || !payload.data) {
        return {
          verificationSource: 'paystack_api',
          status: 'failed',
          txRef: input.txRef,
          providerTransactionId: input.providerTransactionId ?? null,
          chargedAmountMinor: 0,
          processingFeeMinor: 0,
          currency: input.expectedCurrency,
          failureReason: payload.message || 'Unable to verify transaction with Paystack.',
          rawPayload: payload as Record<string, unknown>,
        };
      }

      const d = payload.data;
      const psStatus = String(d.status ?? '').toLowerCase();
      // Official Paystack statuses: success, failed, abandoned, reversed, ongoing, pending, queued
      const mappedStatus: ProviderVerificationResult['status'] =
        psStatus === 'success'
          ? 'successful'
          : psStatus === 'pending' || psStatus === 'ongoing' || psStatus === 'queued'
            ? 'pending'
            : psStatus === 'abandoned'
              ? 'abandoned'
              : 'failed';

      const chargedMinor = Math.max(0, Math.round(Number(d.amount ?? 0)));
      const feeMinor = Math.max(0, Math.round(Number(d.fees ?? 0)));

      return {
        verificationSource: 'paystack_api',
        status: mappedStatus,
        txRef: String(d.reference ?? ''),
        providerTransactionId: d.id != null ? String(d.id) : input.providerTransactionId ?? null,
        chargedAmountMinor: chargedMinor,
        processingFeeMinor: feeMinor,
        currency: String(d.currency ?? '').toUpperCase(),
        failureReason:
          mappedStatus === 'successful'
            ? null
            : d.gateway_response || payload.message || `Paystack payment ${mappedStatus}`,
        rawPayload: payload as Record<string, unknown>,
      };
    }

    // Explicit Paystack Test-Mode Sandbox verification (ONLY when environment === 'test')
    if (input.environment !== 'test') {
      throw new AppError(
        503,
        'Live PAYSTACK_SECRET_KEY is required to verify live transactions.',
      );
    }

    const outcome = input.simulatedOutcome ?? 'failed';
    const simProviderId =
      input.providerTransactionId || `ps_test_${crypto.randomBytes(6).toString('hex')}`;

    return {
      verificationSource: 'test_simulator',
      status: outcome,
      txRef: input.txRef,
      providerTransactionId: simProviderId,
      chargedAmountMinor: outcome === 'successful' ? input.expectedAmountMinor : 0,
      processingFeeMinor:
        outcome === 'successful' ? Math.max(0, input.simulatedFeeMinor ?? 0) : 0,
      currency: input.expectedCurrency,
      failureReason:
        outcome === 'successful'
          ? null
          : outcome === 'cancelled'
            ? 'Checkout was cancelled by the reader in Paystack Test Mode.'
            : outcome === 'abandoned'
              ? 'Paystack checkout session expired before completion.'
              : 'Card or mobile money authorization declined in Paystack Test Mode.',
      rawPayload: {
        mode: 'paystack_test_simulator',
        reference: input.txRef,
        provider_transaction_id: simProviderId,
        outcome,
        currency: input.expectedCurrency,
        amount_minor: outcome === 'successful' ? input.expectedAmountMinor : 0,
        verified_at: new Date().toISOString(),
      },
    };
  }

  /**
   * Official Paystack Create Refund API: POST /refund
   * Invoked when processing a refund for a real Paystack API transaction.
   * Falls back cleanly to manual admin tracking in test simulator mode.
   */
  async initiateRefund(input: RefundInitInput): Promise<RefundInitOutput> {
    const status = this.getRuntimeStatus();
    const secretKey = (process.env.PAYSTACK_SECRET_KEY ?? '').trim();

    if (!status.apiConfigured) {
      return {
        executedViaApi: false,
        providerRefundRef: null,
        status: 'manual_required',
        message: 'PAYSTACK_SECRET_KEY not configured; refund recorded internally in Test Mode.',
      };
    }

    const transactionIdentifier = input.providerTransactionId || input.txRef;
    const response = await fetch(`${PAYSTACK_BASE_URL}/refund`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        transaction: transactionIdentifier,
        amount: Math.round(input.amountMinor),
        currency: input.currency.trim().toUpperCase(),
        customer_note: input.reason?.slice(0, 200) || 'Future Garden purchase refund',
        merchant_note: input.reason?.slice(0, 200) || 'Admin processed refund',
      }),
    });

    const payload = (await response.json().catch(() => ({}))) as {
      status?: boolean;
      message?: string;
      data?: { id?: number | string; status?: string };
    };

    if (!response.ok || payload.status !== true) {
      throw new AppError(
        502,
        payload.message || 'Paystack refund API rejected this refund request.',
      );
    }

    const psRefundStatus = String(payload.data?.status ?? 'pending').toLowerCase();
    return {
      executedViaApi: true,
      providerRefundRef: payload.data?.id != null ? String(payload.data.id) : `ps_ref_${input.txRef}`,
      status: psRefundStatus === 'processed' ? 'processed' : 'pending',
      message: payload.message || 'Refund initiated with Paystack.',
      rawPayload: payload as Record<string, unknown>,
    };
  }

  /**
   * Official Paystack Webhook Signature Verification:
   * Paystack signs the raw JSON request body with HMAC-SHA512 using PAYSTACK_SECRET_KEY
   * and sends the lowercase hex digest in the `x-paystack-signature` header.
   */
  verifyWebhookSignature(
    headers: Record<string, string | string[] | undefined>,
    rawBody: string | Buffer,
  ): {
    valid: boolean;
    reason?: string;
  } {
    const secretKey = (process.env.PAYSTACK_SECRET_KEY ?? '').trim();
    const rawHeader = headers['x-paystack-signature'] ?? headers['X-Paystack-Signature'];
    const receivedSig = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

    if (!secretKey || secretKey.includes('MY_PAYSTACK') || secretKey.includes('YOUR_')) {
      return {
        valid: false,
        reason: 'PAYSTACK_SECRET_KEY is not configured on the server.',
      };
    }
    if (!receivedSig || typeof receivedSig !== 'string') {
      return { valid: false, reason: 'Missing x-paystack-signature header.' };
    }

    const computedHex = crypto
      .createHmac('sha512', secretKey)
      .update(rawBody)
      .digest('hex');

    const a = Buffer.from(receivedSig.trim().toLowerCase(), 'utf8');
    const b = Buffer.from(computedHex.toLowerCase(), 'utf8');
    if (a.length !== b.length) {
      return { valid: false, reason: 'Paystack HMAC-SHA512 webhook signature mismatch.' };
    }
    const ok = crypto.timingSafeEqual(a, b);
    return ok
      ? { valid: true }
      : { valid: false, reason: 'Paystack HMAC-SHA512 webhook signature mismatch.' };
  }

  parseWebhookPayload(body: unknown): ParsedWebhookEvent {
    const obj = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const data = (obj.data && typeof obj.data === 'object' ? obj.data : {}) as Record<string, unknown>;
    const nestedTx =
      data.transaction && typeof data.transaction === 'object'
        ? (data.transaction as Record<string, unknown>)
        : null;

    const eventType = String(obj.event ?? 'unknown').toLowerCase();
    const providerTxId =
      data.id != null
        ? String(data.id)
        : nestedTx?.id != null
          ? String(nestedTx.id)
          : null;
    const txRef =
      typeof data.reference === 'string'
        ? data.reference
        : typeof data.transaction_reference === 'string'
          ? data.transaction_reference
          : typeof nestedTx?.reference === 'string'
            ? nestedTx.reference
            : null;
    const rawStatus = typeof data.status === 'string' ? data.status.toLowerCase() : null;
    const normalizedStatus =
      eventType === 'charge.success' || rawStatus === 'success'
        ? 'successful'
        : eventType === 'charge.failed'
          ? 'failed'
          : rawStatus;

    // Paystack does not send a top-level event id; build a deterministic deduplication key
    const explicitId =
      typeof obj.id === 'string' || typeof obj.id === 'number'
        ? String(obj.id)
        : `${eventType}:${txRef ?? providerTxId ?? crypto.randomUUID()}:${normalizedStatus ?? 'unknown'}`;

    return {
      providerEventId: explicitId,
      eventType,
      txRef,
      providerTransactionId: providerTxId,
      status: normalizedStatus,
      rawPayload: obj,
    };
  }
}

const PROVIDERS = new Map<string, PaymentProviderAdapter>([
  ['paystack', new PaystackPaymentProvider()],
]);

export function getPaymentProvider(code = 'paystack'): PaymentProviderAdapter {
  const normalized = code.trim().toLowerCase();
  const adapter = PROVIDERS.get(normalized);
  if (!adapter) {
    throw new AppError(
      400,
      `Payment provider "${code}" is not yet integrated. Additional country providers can be added to the provider registry without changing core checkout or ledger logic.`,
    );
  }
  return adapter;
}

export function listRegisteredProviderCodes(): string[] {
  return Array.from(PROVIDERS.keys());
}
