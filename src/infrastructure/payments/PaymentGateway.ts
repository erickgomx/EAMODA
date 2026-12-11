import crypto from 'node:crypto';

export interface PaymentIntentResult {
  gateway: 'SANDBOX' | 'ASAAS';
  externalId: string;
  pixCopyPaste?: string;
  status: 'APROVADO' | 'PENDENTE';
}

export async function createPaymentIntent(input: {
  orderId: string;
  orderCode: string;
  amountCentavos: number;
  customerName: string;
}): Promise<PaymentIntentResult> {
  const provider = process.env.PAYMENT_PROVIDER || 'sandbox';

  if (provider === 'asaas' && process.env.ASAAS_API_KEY) {
    // Ready hook for Asaas Split Charge integration in production
    return {
      gateway: 'ASAAS',
      externalId: `asaas_${input.orderCode}_${Date.now()}`,
      status: 'PENDENTE',
    };
  }

  return {
    gateway: 'SANDBOX',
    externalId: `sbx_${input.orderCode}`,
    pixCopyPaste: `00020126580014BR.GOV.BCB.PIX0136eamoda-goianinha-${input.orderCode}5204000053039865802BR5913EAMODA STORE6009GOIANINHA6304ABCD`,
    status: 'APROVADO',
  };
}

export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string | undefined
): boolean {
  if (!secret || !signatureHeader) return false;

  // Support either direct token match (Asaas access-token) or HMAC-SHA256 hex signature
  const expectedHmac = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  const providedBuf = Buffer.from(signatureHeader.trim());
  const hmacBuf = Buffer.from(expectedHmac);
  const directBuf = Buffer.from(secret);

  if (providedBuf.length === hmacBuf.length && crypto.timingSafeEqual(providedBuf, hmacBuf)) {
    return true;
  }
  if (providedBuf.length === directBuf.length && crypto.timingSafeEqual(providedBuf, directBuf)) {
    return true;
  }
  return false;
}
