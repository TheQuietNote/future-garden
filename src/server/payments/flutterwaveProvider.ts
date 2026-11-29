import crypto from 'crypto';
import { AppError } from '../../db/shared.ts';
import {
  CheckoutInitInput,
  CheckoutInitOutput,
  majorToMinor,
  minorToMajor,
  ParsedWebhookEvent,
  PaymentProviderAdapter,
  ProviderRuntimeStatus,
  ProviderVerificationResult,
  VerifyTransactionInput,
} from './provider.ts';

const FLW_BASE_URL = 'https://api.flutterwave.com/v3';

function mapMethodsToFlutterwaveOptions(methods: string[]): string {
  const map: Record<string, string> = {
    card: 'card',
    bank_transfer: 'banktransfer',
    ussd: 'ussd',
    account: 'account',
    mobile_money_ghana: 'mobilemoneyghana',
    mpesa: 'mpesa',
    mobile_money_rwanda: 'mobilemoneyrwanda',
    mobile_money: 'mobilemoneyghana,mpesa,mobilemoneyrwanda',
  };
  const resolved = methods
    .map((m) => map[m.toLowerCase()] ?? m.toLowerCase())
    .filter(Boolean);
  return resolved.length > 0 ? Array.from(new Set(resolved)).join(',') : 'card,banktransfer';
}

export class FlutterwavePaymentProvider implements PaymentProviderAdapter {
  readonly code = 'flutterwave';
  readonly displayName = 'Flutterwave';

  getRuntimeStatus(): ProviderRuntimeStatus {
    const secretKey = (process.env.FLUTTERWAVE_SECRET_KEY ?? '').trim();
    const publicKey = (process.env.FLUTTERWAVE_PUBLIC_KEY ?? '').trim();
    const webhookHash = (process.env.FLUTTERWAVE_WEBHOOK_SECRET_HASH ?? '').trim();
    const liveGate = (process.env.ALLOW_LIVE_PAYMENTS ?? 'false').trim().toLowerCase() === 'true';
    const envMode =
      (process.env.PAYMENT_ENVIRONMENT ?? 'test').trim().toLowerCase() === 'live' && liveGate
        ? 'live'
        : 'test';

    return {
      providerCode: this.code,
      flutterwaveApiConfigured: secretKey.length > 10,
      publicKeyConfigured: publicKey.length > 10,
      webhookSecretConfigured: webhookHash.length >= 8,
      liveEnvGateEnabled: liveGate,
      secretKeyIsTestKey: secretKey.includes('_TEST'),
      configuredEnvMode: envMode,
    };
  }

  async initializeCheckout(input: CheckoutInitInput): Promise<CheckoutInitOutput> {
    const status = this.getRuntimeStatus();
    const secretKey = (process.env.FLUTTERWAVE_SECRET_KEY ?? '').trim();

    if (input.environment === 'live') {
      if (!status.liveEnvGateEnabled) {
        throw new AppError(
          403,
          'Live payments are disabled by server configuration (ALLOW_LIVE_PAYMENTS=false).',
        );
      }
      if (!status.flutterwaveApiConfigured || status.secretKeyIsTestKey) {
        throw new AppError(
          503,
          'Live Flutterwave secret key is not configured. Live payments cannot be started.',
        );
      }
    }

    // Real Flutterwave v3 Standard Checkout API call when secret key is configured
    if (status.flutterwaveApiConfigured) {
      const amountMajor = minorToMajor(input.amountMinor, input.minorUnits);
      const response = await fetch(`${FLW_BASE_URL}/payments`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tx_ref: input.txRef,
          amount: amountMajor,
          currency: input.currency,
          redirect_url: input.redirectUrl,
          payment_options: mapMethodsToFlutterwaveOptions(input.paymentMethods),
          customer: {
            email: input.customerEmail,
            name: input.customerName,
          },
          customizations: {
            title: 'Future Garden',
            description: `Unlock "${input.publicationTitle}"`,
          },
          meta: {
            publication_id: input.publicationId,
            buyer_uid: input.buyerUid,
            writer_uid: input.writerUid,
            country_code: input.countryCode,
            environment: input.environment,
          },
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        status?: string;
        message?: string;
        data?: { link?: string };
      };

      if (!response.ok || payload.status !== 'success' || !payload.data?.link) {
        throw new AppError(
          502,
          payload.message || 'Flutterwave could not initialize the checkout session.',
        );
      }

      return {
        checkoutUrl: payload.data.link,
        mode: 'flutterwave_hosted',
      };
    }

    // In TEST mode without FLUTTERWAVE_SECRET_KEY set yet, use the explicit test-mode simulator route
    // (never allowed when environment === 'live').
    return {
      checkoutUrl: `#/checkout/${encodeURIComponent(input.txRef)}`,
      mode: 'test_simulator',
    };
  }

  async verifyTransaction(input: VerifyTransactionInput): Promise<ProviderVerificationResult> {
    const status = this.getRuntimeStatus();
    const secretKey = (process.env.FLUTTERWAVE_SECRET_KEY ?? '').trim();

    if (input.environment === 'live' && input.simulatedOutcome) {
      throw new AppError(403, 'Test-mode simulation is strictly forbidden for live transactions.');
    }

    // Real Flutterwave v3 server-side verification
    if (status.flutterwaveApiConfigured && !input.simulatedOutcome) {
      const endpoint = input.providerTransactionId
        ? `${FLW_BASE_URL}/transactions/${encodeURIComponent(input.providerTransactionId)}/verify`
        : `${FLW_BASE_URL}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(input.txRef)}`;

      const response = await fetch(endpoint, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
      });

      const payload = (await response.json().catch(() => ({}))) as {
        status?: string;
        message?: string;
        data?: {
          id?: number | string;
          tx_ref?: string;
          status?: string;
          amount?: number;
          charged_amount?: number;
          app_fee?: number;
          currency?: string;
          processor_response?: string;
        };
      };

      if (!response.ok || !payload.data) {
        return {
          verificationSource: 'flutterwave_api',
          status: 'failed',
          txRef: input.txRef,
          providerTransactionId: input.providerTransactionId ?? null,
          chargedAmountMinor: 0,
          processingFeeMinor: 0,
          currency: input.expectedCurrency,
          failureReason: payload.message || 'Unable to verify transaction with Flutterwave.',
          rawPayload: payload as Record<string, unknown>,
        };
      }

      const d = payload.data;
      const flwStatus = String(d.status ?? '').toLowerCase();
      const mappedStatus: ProviderVerificationResult['status'] =
        flwStatus === 'successful'
          ? 'successful'
          : flwStatus === 'pending'
            ? 'pending'
            : flwStatus === 'cancelled'
              ? 'cancelled'
              : 'failed';

      const chargedMajor = Number(d.charged_amount ?? d.amount ?? 0);
      const feeMajor = Number(d.app_fee ?? 0);

      return {
        verificationSource: 'flutterwave_api',
        status: mappedStatus,
        txRef: String(d.tx_ref ?? ''),
        providerTransactionId: d.id ? String(d.id) : input.providerTransactionId ?? null,
        chargedAmountMinor: majorToMinor(chargedMajor, input.minorUnits),
        processingFeeMinor: majorToMinor(feeMajor, input.minorUnits),
        currency: String(d.currency ?? '').toUpperCase(),
        failureReason:
          mappedStatus === 'successful'
            ? null
            : d.processor_response || payload.message || `Payment ${mappedStatus}`,
        rawPayload: payload as Record<string, unknown>,
      };
    }

    // Explicit Flutterwave Test-Mode Sandbox verification (ONLY when environment === 'test')
    if (input.environment !== 'test') {
      throw new AppError(
        503,
        'Flutterwave API secret key is required to verify live transactions.',
      );
    }

    const outcome = input.simulatedOutcome ?? 'failed';
    const simProviderId = input.providerTransactionId || `flw_test_${crypto.randomBytes(6).toString('hex')}`;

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
            ? 'Checkout was cancelled by the reader in test mode.'
            : outcome === 'abandoned'
              ? 'Checkout session expired before completion.'
              : 'Card or mobile money authorization declined in test mode.',
      rawPayload: {
        mode: 'flutterwave_test_simulator',
        tx_ref: input.txRef,
        provider_transaction_id: simProviderId,
        outcome,
        currency: input.expectedCurrency,
        amount_minor: outcome === 'successful' ? input.expectedAmountMinor : 0,
        verified_at: new Date().toISOString(),
      },
    };
  }

  verifyWebhookSignature(headers: Record<string, string | string[] | undefined>): {
    valid: boolean;
    reason?: string;
  } {
    const expectedHash = (process.env.FLUTTERWAVE_WEBHOOK_SECRET_HASH ?? '').trim();
    const rawHeader = headers['verif-hash'] ?? headers['Verif-Hash'];
    const receivedHash = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

    if (!expectedHash) {
      return {
        valid: false,
        reason: 'FLUTTERWAVE_WEBHOOK_SECRET_HASH is not configured on the server.',
      };
    }
    if (!receivedHash || typeof receivedHash !== 'string') {
      return { valid: false, reason: 'Missing verif-hash header.' };
    }

    const a = Buffer.from(receivedHash.trim(), 'utf8');
    const b = Buffer.from(expectedHash, 'utf8');
    if (a.length !== b.length) {
      return { valid: false, reason: 'Webhook signature mismatch.' };
    }
    const ok = crypto.timingSafeEqual(a, b);
    return ok ? { valid: true } : { valid: false, reason: 'Webhook signature mismatch.' };
  }

  parseWebhookPayload(body: unknown): ParsedWebhookEvent {
    const obj = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const data = (obj.data && typeof obj.data === 'object' ? obj.data : {}) as Record<string, unknown>;
    const eventType = String(obj.event ?? obj['event.type'] ?? 'unknown');
    const providerTxId = data.id != null ? String(data.id) : null;
    const txRef = typeof data.tx_ref === 'string' ? data.tx_ref : null;
    const status = typeof data.status === 'string' ? data.status.toLowerCase() : null;
    const explicitId =
      typeof obj.id === 'string' || typeof obj.id === 'number'
        ? String(obj.id)
        : providerTxId
          ? `${eventType}:${providerTxId}:${status ?? 'unknown'}`
          : `${eventType}:${txRef ?? crypto.randomUUID()}:${status ?? 'unknown'}`;

    return {
      providerEventId: explicitId,
      eventType,
      txRef,
      providerTransactionId: providerTxId,
      status,
      rawPayload: obj,
    };
  }
}

const PROVIDERS = new Map<string, PaymentProviderAdapter>([
  ['flutterwave', new FlutterwavePaymentProvider()],
]);

export function getPaymentProvider(code = 'flutterwave'): PaymentProviderAdapter {
  const adapter = PROVIDERS.get(code.toLowerCase());
  if (!adapter) {
    throw new AppError(400, `Unsupported payment provider: ${code}`);
  }
  return adapter;
}
