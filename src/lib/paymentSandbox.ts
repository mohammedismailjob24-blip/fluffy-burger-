import type { PaymentMethod, PaymentStatus } from '../types/menu';

/**
 * Payment Architecture (Experimental Sandbox Prototype Only)
 *
 * Security invariants:
 * - Zero raw card numbers, expiry dates, or CVV stored anywhere in state or Firestore.
 * - All card and CliQ workflows use explicit simulated sandbox results.
 * - Idempotency key prevents duplicate payment submissions.
 * - Production integration MUST execute server-side with HMAC-verified webhooks
 *   using merchant credentials owned by the restaurant (e.g. MEPS, PayTabs Jordan, CliQ).
 */

export interface PaymentRequest {
  amountJd: number;
  method: PaymentMethod;
  idempotencyKey: string;
  simulateOutcome: 'succeed' | 'pending' | 'decline';
}

export interface PaymentResult {
  ok: boolean;
  status: PaymentStatus;
  sandboxRef: string;
  providerLabel: string;
  messageEn: string;
  messageAr: string;
}

export interface PaymentGatewayAdapter {
  id: string;
  label: string;
  productionProviderExample: string;
  requiresBackendSecret: boolean;
  processSandbox(req: PaymentRequest): Promise<PaymentResult>;
}

const processedKeys: Record<string, PaymentResult> = {};

function makeRef(prefix: string): string {
  return `SANDBOX-${prefix}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

export const PAYMENT_ADAPTERS: Record<PaymentMethod, PaymentGatewayAdapter> = {
  cash_on_delivery: {
    id: 'cash_on_delivery',
    label: 'Cash on Delivery (Demo)',
    productionProviderExample: 'In-house driver collection',
    requiresBackendSecret: false,
    async processSandbox(req) {
      return {
        ok: true,
        status: 'pending_cod',
        sandboxRef: makeRef('COD'),
        providerLabel: 'Cash on Delivery (Prototype)',
        messageEn: `Demo order set for ${req.amountJd.toFixed(2)} JOD cash on delivery. No real money collected.`,
        messageAr: `طلب تجريبي بقيمة ${req.amountJd.toFixed(2)} د.أ دفع عند الاستلام. لا يتم تحصيل أي مبالغ حقيقية.`,
      };
    },
  },
  visa_sandbox: {
    id: 'visa_sandbox',
    label: 'Visa (Sandbox Simulation)',
    productionProviderExample: 'MEPS Jordan / PayTabs Hosted Checkout',
    requiresBackendSecret: true,
    async processSandbox(req) {
      await new Promise((r) => setTimeout(r, 450));
      if (req.simulateOutcome === 'decline') {
        return {
          ok: false,
          status: 'simulated_failed',
          sandboxRef: makeRef('VISA-FAIL'),
          providerLabel: 'MEPS / PayTabs Adapter Stub',
          messageEn: 'Simulated Visa decline (sandbox test). No card was charged.',
          messageAr: 'رفض تجريبي لبطاقة فيزا (بيئة اختبار). لم يتم خصم أي مبلغ.',
        };
      }
      return {
        ok: true,
        status: 'simulated_paid',
        sandboxRef: makeRef('VISA'),
        providerLabel: 'MEPS / PayTabs Adapter Stub',
        messageEn: 'Simulated Visa payment approved in sandbox. No real card data entered or stored.',
        messageAr: 'تمت محاكاة نجاح الدفع بفيزا في بيئة الاختبار. لم يتم إدخال أو حفظ بيانات بطاقة حقيقية.',
      };
    },
  },
  mastercard_sandbox: {
    id: 'mastercard_sandbox',
    label: 'Mastercard (Sandbox Simulation)',
    productionProviderExample: 'MEPS Jordan / PayTabs Hosted Checkout',
    requiresBackendSecret: true,
    async processSandbox(req) {
      await new Promise((r) => setTimeout(r, 450));
      if (req.simulateOutcome === 'decline') {
        return {
          ok: false,
          status: 'simulated_failed',
          sandboxRef: makeRef('MC-FAIL'),
          providerLabel: 'MEPS / PayTabs Adapter Stub',
          messageEn: 'Simulated Mastercard decline (sandbox test). No card was charged.',
          messageAr: 'رفض تجريبي لبطاقة ماستركارد (بيئة اختبار). لم يتم خصم أي مبلغ.',
        };
      }
      return {
        ok: true,
        status: 'simulated_paid',
        sandboxRef: makeRef('MC'),
        providerLabel: 'MEPS / PayTabs Adapter Stub',
        messageEn: 'Simulated Mastercard payment approved in sandbox. Zero CVV or PAN stored.',
        messageAr: 'تمت محاكاة نجاح الدفع بماستركارد في بيئة الاختبار بدون حفظ أي بيانات حساسة.',
      };
    },
  },
  cliq_sandbox: {
    id: 'cliq_sandbox',
    label: 'CliQ Jordan (Sandbox Workflow)',
    productionProviderExample: 'Authorized CliQ Merchant PSP / Bank API',
    requiresBackendSecret: true,
    async processSandbox(req) {
      await new Promise((r) => setTimeout(r, 400));
      if (req.simulateOutcome === 'decline') {
        return {
          ok: false,
          status: 'simulated_failed',
          sandboxRef: makeRef('CLIQ-FAIL'),
          providerLabel: 'CliQ Merchant Adapter Stub',
          messageEn: 'Simulated CliQ rejection/timeout. Ready for official bank webhook integration.',
          messageAr: 'رفض تجريبي لتحويل كليك. الطبقة جاهزة للربط الرسمي مع البنك مستقبلاً.',
        };
      }
      if (req.simulateOutcome === 'pending') {
        return {
          ok: true,
          status: 'simulated_pending_cliq',
          sandboxRef: makeRef('CLIQ-PEND'),
          providerLabel: 'CliQ Merchant Adapter Stub',
          messageEn: 'Simulated CliQ payment awaiting webhook confirmation (not a real transfer).',
          messageAr: 'محاكاة انتظار تأكيد تحويل كليك عبر إشعار البنك (ليس تحويلاً حقيقياً).',
        };
      }
      return {
        ok: true,
        status: 'simulated_paid',
        sandboxRef: makeRef('CLIQ'),
        providerLabel: 'CliQ Merchant Adapter Stub',
        messageEn: 'Simulated CliQ instant confirmation. Demo only — no bank connected.',
        messageAr: 'محاكاة تأكيد فوري عبر كليك (تجريبي فقط بدون ربط بنكي).',
      };
    },
  },
};

export async function executeSandboxPayment(req: PaymentRequest): Promise<PaymentResult> {
  // Duplicate-submission protection via idempotency key
  if (processedKeys[req.idempotencyKey]) {
    return processedKeys[req.idempotencyKey];
  }
  const adapter = PAYMENT_ADAPTERS[req.method];
  const result = await adapter.processSandbox(req);
  if (result.ok) {
    processedKeys[req.idempotencyKey] = result;
  }
  return result;
}

export function formatPaymentStatus(status: PaymentStatus, lang: 'en' | 'ar'): string {
  const labels: Record<PaymentStatus, { en: string; ar: string }> = {
    pending_cod: { en: 'Cash on delivery (Demo)', ar: 'دفع عند الاستلام (تجريبي)' },
    simulated_paid: { en: 'Simulated paid (Sandbox)', ar: 'مدفوع تجريبياً (Sandbox)' },
    simulated_pending_cliq: { en: 'CliQ pending webhook (Sandbox)', ar: 'بانتظار تأكيد كليك (تجريبي)' },
    simulated_failed: { en: 'Simulated declined', ar: 'مرفوض تجريبياً' },
    simulated_refunded: { en: 'Simulated refunded', ar: 'مسترد تجريبياً' },
  };
  return labels[status]?.[lang] ?? status;
}
