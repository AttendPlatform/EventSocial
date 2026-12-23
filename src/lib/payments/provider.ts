export type PaymentProviderName = "paystack";

export type SupportedCurrency = "NGN" | "USD";

export type FeeBearer = "organizer" | "attendee";

export type PaymentTransactionStatus =
  | "initialized"
  | "pending"
  | "success"
  | "failed"
  | "abandoned"
  | "failed_validation"
  | "refund_pending"
  | "refunded"
  | "partially_refunded";

export type OrderStatus =
  | "pending"
  | "paid"
  | "paid_unfulfilled"
  | "expired"
  | "cancelled"
  | "refunded"
  | "partially_refunded";

export type PaymentProviderStatus = "pending" | "success" | "failed" | "abandoned";

export type RefundProviderStatus =
  | "pending"
  | "processing"
  | "processed"
  | "pending_funds"
  | "failed";

export interface PaymentMetadata {
  orderId: string;
  eventId: string;
  userId: string;
  idempotencyKey: string;
}

export interface InitializePaymentInput {
  reference: string;
  amountMinor: bigint;
  currency: SupportedCurrency;
  customerEmail: string;
  callbackUrl: string;
  subaccountCode?: string | null;
  platformFeeMinor?: bigint;
  feeBearer: FeeBearer;
  metadata: PaymentMetadata;
}

export interface InitializePaymentResult {
  provider: PaymentProviderName;
  reference: string;
  authorizationUrl: string;
  accessCode?: string;
  rawPayload: Record<string, unknown>;
}

export interface VerifyPaymentResult {
  provider: PaymentProviderName;
  reference: string;
  status: PaymentProviderStatus;
  amountMinor: bigint;
  currency: SupportedCurrency;
  reportedFeeMinor: bigint | null;
  paidAt: string | null;
  providerTransactionId: string | null;
  channel: string | null;
  metadata: Partial<PaymentMetadata>;
  rawPayload: Record<string, unknown>;
}

export interface RefundPaymentInput {
  transactionReference: string;
  amountMinor: bigint;
  currency: SupportedCurrency;
  idempotencyKey: string;
  merchantNote?: string;
  customerNote?: string;
}

export interface RefundPaymentResult {
  provider: PaymentProviderName;
  refundReference: string;
  transactionReference: string;
  status: RefundProviderStatus;
  amountMinor: bigint;
  currency: SupportedCurrency;
  rawPayload: Record<string, unknown>;
}

export interface WebhookSignatureInput {
  rawBody: string;
  signatureHeader: string | null | undefined;
}

export type WebhookSignatureFailureReason =
  | "missing_signature"
  | "invalid_format"
  | "signature_mismatch";

export interface WebhookSignatureVerificationResult {
  valid: boolean;
  reason?: WebhookSignatureFailureReason;
}

export type PaymentProviderErrorCode =
  | "invalid_input"
  | "authentication_failed"
  | "insufficient_balance"
  | "not_found"
  | "rate_limited"
  | "provider_unavailable"
  | "timeout"
  | "unexpected_response";

export class PaymentProviderError extends Error {
  readonly code: PaymentProviderErrorCode;
  readonly provider: PaymentProviderName;
  readonly statusCode: number | null;
  readonly retryable: boolean;

  constructor(
    provider: PaymentProviderName,
    code: PaymentProviderErrorCode,
    message: string,
    options?: { statusCode?: number | null; retryable?: boolean; cause?: unknown }
  ) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "PaymentProviderError";
    this.provider = provider;
    this.code = code;
    this.statusCode = options?.statusCode ?? null;
    this.retryable =
      options?.retryable ??
      (code === "rate_limited" || code === "provider_unavailable" || code === "timeout");
  }
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  initialize(input: InitializePaymentInput): Promise<InitializePaymentResult>;
  verify(reference: string): Promise<VerifyPaymentResult>;
  refund(input: RefundPaymentInput): Promise<RefundPaymentResult>;
  verifyWebhookSignature(
    input: WebhookSignatureInput
  ): WebhookSignatureVerificationResult;
}
