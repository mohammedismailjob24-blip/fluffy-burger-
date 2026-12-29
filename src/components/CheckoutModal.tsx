import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CreditCard,
  MapPin,
  ShieldCheck,
  Store,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  type CartItem,
  type DeliveryConfig,
  type DeliveryZone,
  type Language,
  type LatLng,
  type OrderRecord,
  type PaymentMethod,
  type PromoCode,
  type Promotion,
} from '../types/menu';
import { DEMO_BRANCH_OPTIONS, DEMO_CUSTOMER_PRESETS } from '../data/officialMenu';
import { formatJd, submitOrder } from '../lib/firestoreService';
import {
  calculateDeliveryQuote,
  evaluateAutoPromotion,
  haversineKm,
  incrementLocalPromoUsage,
  validatePromoCode,
} from '../lib/pricingEngine';
import { executeSandboxPayment, formatPaymentStatus } from '../lib/paymentSandbox';
import { DeliveryLocationPickerMap, type RouteMetrics } from './MapsWidget';

interface CheckoutModalProps {
  open: boolean;
  onClose: () => void;
  items: CartItem[];
  promotions: Promotion[];
  promoCodes: PromoCode[];
  deliveryConfig: DeliveryConfig;
  deliveryZones: DeliveryZone[];
  lang: Language;
  user: User | null;
  mapsAvailable: boolean;
  onOrderConfirmed: (order: OrderRecord) => void;
}

export function CheckoutModal({
  open,
  onClose,
  items,
  promotions,
  promoCodes,
  deliveryConfig,
  deliveryZones,
  lang,
  user,
  mapsAvailable,
  onOrderConfirmed,
}: CheckoutModalProps) {
  const [fulfillment, setFulfillment] = useState<'delivery' | 'pickup'>('delivery');
  const [branchId, setBranchId] = useState(DEMO_BRANCH_OPTIONS[0].id);
  const [customerName, setCustomerName] = useState(user?.displayName || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState(DEMO_CUSTOMER_PRESETS[0].address);
  const [customerCoords, setCustomerCoords] = useState<LatLng | null>(
    DEMO_CUSTOMER_PRESETS[0].coords
  );
  const [routeMetrics, setRouteMetrics] = useState<RouteMetrics>(() => {
    const dist = Math.max(
      0.5,
      Math.round(
        haversineKm(DEMO_BRANCH_OPTIONS[0].coords, DEMO_CUSTOMER_PRESETS[0].coords) * 1.28 * 10
      ) / 10
    );
    return {
      distanceKm: dist,
      etaMinutes: Math.max(8, Math.round(dist * 3.2 + 4)),
      source: 'estimate_fallback',
    };
  });
  const [notes, setNotes] = useState('');
  const [promoInput, setPromoInput] = useState('');
  const [appliedCode, setAppliedCode] = useState('');
  const [promoFeedback, setPromoFeedback] = useState<{
    ok: boolean;
    message: string;
    discountJd: number;
  } | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash_on_delivery');
  const [simOutcome, setSimOutcome] = useState<'succeed' | 'pending' | 'decline'>('succeed');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);
  const [idempotencyKey] = useState(
    () => `idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  );

  const selectedBranch =
    DEMO_BRANCH_OPTIONS.find((b) => b.id === branchId) || DEMO_BRANCH_OPTIONS[0];

  const subtotal = useMemo(
    () => Math.round(items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0) * 100) / 100,
    [items]
  );

  const autoPromo = useMemo(
    () => evaluateAutoPromotion(items, promotions),
    [items, promotions]
  );

  const deliveryQuote = useMemo(() => {
    if (fulfillment === 'pickup') {
      return {
        deliverable: true,
        feeJd: 0,
        distanceKm: 0,
        zone: null,
        breakdownEn: 'Branch pickup — no delivery fee',
        breakdownAr: 'استلام من الفرع — بدون رسوم توصيل',
      };
    }
    return calculateDeliveryQuote(
      deliveryConfig,
      deliveryZones,
      customerCoords,
      routeMetrics.distanceKm
    );
  }, [fulfillment, deliveryConfig, deliveryZones, customerCoords, routeMetrics.distanceKm]);

  if (!open) return null;

  const codeDiscount = promoFeedback?.ok ? promoFeedback.discountJd : 0;
  // Best single discount or combined cleanly capped at subtotal
  const totalDiscount = Math.min(
    subtotal,
    Math.round((autoPromo.discountJd + codeDiscount) * 100) / 100
  );
  const finalTotal = Math.max(
    0,
    Math.round((subtotal - totalDiscount + deliveryQuote.feeJd) * 100) / 100
  );

  const handleApplyPromo = () => {
    const res = validatePromoCode(promoInput, subtotal, promoCodes);
    setPromoFeedback({
      ok: res.valid,
      message: lang === 'ar' ? res.messageAr : res.messageEn,
      discountJd: res.discountJd,
    });
    setAppliedCode(res.valid && res.codeObj ? res.codeObj.code : '');
  };

  const handleSelectPreset = (preset: (typeof DEMO_CUSTOMER_PRESETS)[number]) => {
    setCustomerCoords(preset.coords);
    setDeliveryAddress(preset.address);
    const estKm = Math.max(
      0.5,
      Math.round(haversineKm(selectedBranch.coords, preset.coords) * 1.28 * 10) / 10
    );
    setRouteMetrics({
      distanceKm: estKm,
      etaMinutes: Math.max(6, Math.round(estKm * 3.2 + 4)),
      source: mapsAvailable ? 'google_routes' : 'estimate_fallback',
    });
  };

  const handlePlaceOrder = async () => {
    setErrorMsg('');
    if (!customerName.trim() || !customerPhone.trim()) {
      setErrorMsg(
        lang === 'ar'
          ? 'يرجى إدخال الاسم الكامل ورقم هاتف تجريبي.'
          : 'Please enter your name and a phone number (demo/placeholder allowed).'
      );
      return;
    }
    if (fulfillment === 'delivery' && !deliveryQuote.deliverable) {
      setErrorMsg(
        lang === 'ar'
          ? deliveryQuote.reasonAr || 'الموقع خارج نطاق التوصيل.'
          : deliveryQuote.reasonEn || 'Location is outside the delivery area.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const paymentRes = await executeSandboxPayment({
        amountJd: finalTotal,
        method: paymentMethod,
        idempotencyKey,
        simulateOutcome: paymentMethod === 'cash_on_delivery' ? 'succeed' : simOutcome,
      });

      if (!paymentRes.ok) {
        setErrorMsg(lang === 'ar' ? paymentRes.messageAr : paymentRes.messageEn);
        setSubmitting(false);
        return;
      }

      const orderNumber = `DEMO-${Math.floor(100000 + Math.random() * 900000)}`;
      const itemLines = items.map((item) => {
        const extras: string[] = [];
        if (item.selectedSpice) extras.push(item.selectedSpice);
        if (item.extraCrispyCount > 0) extras.push(`+${item.extraCrispyCount} crispy`);
        if (item.extraSauces.length > 0) {
          extras.push(`+${item.extraSauces.map((s) => s.nameEn).join(', ')}`);
        }
        if (item.notes) extras.push(item.notes);
        return {
          itemId: item.itemId,
          nameEn: item.nameEn,
          nameAr: item.nameAr,
          optionLabelEn: item.optionLabelEn,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          extrasSummary: extras.join('; '),
        };
      });

      const summaryText = [
        `[${orderNumber}] Unofficial Prototype Demo Order`,
        `${fulfillment === 'delivery' ? 'Delivery' : 'Pickup'} · ${selectedBranch.labelEn}`,
        ...itemLines.map(
          (i) =>
            `${i.quantity}x ${i.nameEn} (${i.optionLabelEn})${
              i.extrasSummary ? ` [${i.extrasSummary}]` : ''
            } — ${formatJd(i.unitPrice * i.quantity)}`
        ),
        `Subtotal: ${formatJd(subtotal)}`,
        totalDiscount > 0 ? `Discounts: -${formatJd(totalDiscount)}` : null,
        `Delivery Fee (locked): ${formatJd(deliveryQuote.feeJd)}`,
        `Total: ${formatJd(finalTotal)}`,
        `Payment: ${paymentRes.providerLabel} (${paymentRes.sandboxRef})`,
      ]
        .filter(Boolean)
        .join('\n')
        .slice(0, 2390);

      const saved = await submitOrder({
        orderNumber,
        isGuestDemo: !user,
        fulfillment,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        branch: lang === 'ar' ? selectedBranch.labelAr : selectedBranch.labelEn,
        deliveryAddress: fulfillment === 'delivery' ? deliveryAddress.trim() || 'Pinned Location' : 'Branch Pickup',
        deliveryZoneName:
          fulfillment === 'delivery'
            ? deliveryQuote.zone
              ? lang === 'ar'
                ? deliveryQuote.zone.nameAr
                : deliveryQuote.zone.nameEn
              : 'Distance Calculation'
            : 'Pickup',
        customerCoords: fulfillment === 'delivery' ? customerCoords : null,
        restaurantCoords: selectedBranch.coords,
        distanceKm: fulfillment === 'delivery' ? deliveryQuote.distanceKm : 0,
        distanceSource: fulfillment === 'delivery' ? routeMetrics.source : 'pickup',
        etaMinutes: fulfillment === 'delivery' ? routeMetrics.etaMinutes + 15 : 15,
        notes: notes.trim(),
        items: itemLines,
        itemCount: items.reduce((s, i) => s + i.quantity, 0),
        subtotalJd: subtotal,
        promoDiscountJd: totalDiscount,
        autoPromoTitle: autoPromo.discountJd > 0 ? autoPromo.titleEn : '',
        promoCode: appliedCode,
        deliveryFeeJd: deliveryQuote.feeJd,
        totalJd: finalTotal,
        summaryText,
        paymentMethod,
        paymentStatus: paymentRes.status,
        sandboxPaymentRef: paymentRes.sandboxRef,
        idempotencyKey,
        status: 'received',
        rejectionReason: '',
        prepTimeMinutes: 15,
        assignedDriverId: '',
        assignedDriverName: '',
        trackingConsentActive: false,
        stageTimestamps: { received: new Date().toISOString() },
      });

      if (appliedCode) incrementLocalPromoUsage(appliedCode);
      setConfirmedOrder(saved);
      onOrderConfirmed(saved);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not complete demo checkout.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Checkout"
      onClick={onClose}
    >
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className="w-full sm:max-w-4xl max-h-[94vh] bg-white sm:rounded-2xl rounded-t-2xl flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#e8eceb] bg-[#fafbfa]">
          <div>
            <h2 className="text-lg font-semibold text-[#161d21]">
              {confirmedOrder
                ? lang === 'ar'
                  ? 'تم إنشاء الطلب التجريبي'
                  : 'Demo order confirmed'
                : lang === 'ar'
                ? 'إتمام الطلب (بيئة تجريبية غير رسمية)'
                : 'Checkout (Unofficial Sandbox Prototype)'}
            </h2>
            <p className="text-xs text-[#68757a]">
              {lang === 'ar'
                ? 'لا يتم تنفيذ أي طلب حقيقي أو خصم مالي فعلي — يمكنك إكمال الطلب كضيف.'
                : 'No real order or charge is processed. Guest checkout is enabled.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#4a575c] hover:bg-[#e8eceb]"
            aria-label="Close checkout"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        {confirmedOrder ? (
          <div className="flex-1 overflow-y-auto p-6 sm:p-10 text-center space-y-5">
            <div className="w-14 h-14 mx-auto rounded-full bg-[#e9f4f0] text-[#2d6a5c] flex items-center justify-center">
              <Check className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <p className="text-xs uppercase tracking-wider text-[#5d6b70]">
                {lang === 'ar' ? 'رقم الطلب التجريبي' : 'Demo order reference'}
              </p>
              <h3 className="text-2xl font-bold text-[#161d21] tabular-nums">
                {confirmedOrder.orderNumber}
              </h3>
            </div>

            <div className="max-w-md mx-auto text-start bg-[#f7f9f8] border border-[#e3e7e6] rounded-xl p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-[#5d6b70]">
                  {lang === 'ar' ? 'النوع' : 'Fulfillment'}
                </span>
                <span className="font-medium text-[#161d21]">
                  {confirmedOrder.fulfillment === 'delivery'
                    ? lang === 'ar'
                      ? 'توصيل'
                      : 'Delivery'
                    : lang === 'ar'
                    ? 'استلام من الفرع'
                    : 'Pickup'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5d6b70]">
                  {lang === 'ar' ? 'حالة الدفع' : 'Payment status'}
                </span>
                <span className="font-medium text-[#2d6a5c]">
                  {formatPaymentStatus(confirmedOrder.paymentStatus, lang)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5d6b70]">
                  {lang === 'ar' ? 'المرجع التجريبي' : 'Sandbox ref'}
                </span>
                <span className="font-mono text-xs text-[#161d21]">
                  {confirmedOrder.sandboxPaymentRef}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5d6b70]">
                  {lang === 'ar' ? 'رسوم التوصيل المثبتة' : 'Locked delivery fee'}
                </span>
                <span className="tabular-nums font-medium">
                  {formatJd(confirmedOrder.deliveryFeeJd)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#e3e7e6] font-semibold">
                <span>{lang === 'ar' ? 'الإجمالي' : 'Final total'}</span>
                <span className="tabular-nums">{formatJd(confirmedOrder.totalJd)}</span>
              </div>
            </div>

            <p className="text-xs text-[#68757a] max-w-md mx-auto">
              {confirmedOrder.isGuestDemo
                ? lang === 'ar'
                  ? 'تم حفظ هذا الطلب التجريبي في متصفحك (Guest Demo) ويمكنك تجربة جميع مراحل التتبع الثماني الآن.'
                  : 'Saved locally in your browser as a Guest Demo order so you can preview all 8 live tracking stages immediately.'
                : lang === 'ar'
                ? 'تم حفظ الطلب في قاعدة البيانات التجريبية (Firebase Firestore).'
                : 'Saved to the prototype Firestore database under your signed-in account.'}
            </p>

            <button
              type="button"
              onClick={onClose}
              className="px-6 py-3 rounded-xl bg-[#2d6a5c] text-white text-sm font-semibold hover:bg-[#215046]"
            >
              {lang === 'ar' ? 'تتبع الطلب الآن' : 'Track order status'}
            </button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x lg:rtl:divide-x-reverse divide-[#e8eceb]">
            {/* Left Form */}
            <div className="lg:col-span-7 p-6 space-y-6">
              {/* Fulfillment Switch */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5d6b70]">
                  {lang === 'ar' ? '1. طريقة الاستلام' : '1. Fulfillment'}
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setFulfillment('delivery')}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-sm font-medium transition-colors ${
                      fulfillment === 'delivery'
                        ? 'border-[#2d6a5c] bg-[#f1f7f5] text-[#161d21]'
                        : 'border-[#dce2e0] text-[#4a575c] hover:bg-[#f7f9f8]'
                    }`}
                  >
                    <Truck className="w-4 h-4 text-[#2d6a5c]" />
                    {lang === 'ar' ? 'توصيل للموقع' : 'Delivery'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFulfillment('pickup')}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-sm font-medium transition-colors ${
                      fulfillment === 'pickup'
                        ? 'border-[#2d6a5c] bg-[#f1f7f5] text-[#161d21]'
                        : 'border-[#dce2e0] text-[#4a575c] hover:bg-[#f7f9f8]'
                    }`}
                  >
                    <Store className="w-4 h-4 text-[#2d6a5c]" />
                    {lang === 'ar' ? 'استلام من الفرع' : 'Branch pickup'}
                  </button>
                </div>
              </div>

              {/* Branch & Customer */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5d6b70]">
                  {lang === 'ar' ? '2. الفرع وبيانات العميل' : '2. Branch & contact (Guest OK)'}
                </h3>
                <select
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#d6dedb] bg-white focus:outline-none focus:ring-2 focus:ring-[#2d6a5c]/30"
                >
                  {DEMO_BRANCH_OPTIONS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {lang === 'ar' ? b.labelAr : b.labelEn}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    placeholder={lang === 'ar' ? 'الاسم الكامل' : 'Full name'}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="px-3.5 py-2.5 text-sm rounded-lg border border-[#d6dedb] focus:outline-none focus:ring-2 focus:ring-[#2d6a5c]/30"
                  />
                  <input
                    type="tel"
                    placeholder={lang === 'ar' ? 'رقم هاتف تجريبي (07XXXXXXXX)' : 'Phone (demo placeholder OK)'}
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="px-3.5 py-2.5 text-sm rounded-lg border border-[#d6dedb] focus:outline-none focus:ring-2 focus:ring-[#2d6a5c]/30"
                  />
                </div>
              </div>

              {/* Map Picker (Delivery Only) */}
              {fulfillment === 'delivery' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5d6b70]">
                      {lang === 'ar' ? '3. موقع التوصيل وحساب الرسوم' : '3. Delivery pin & fee calculator'}
                    </h3>
                    <span className="text-[11px] text-[#5d6b70] tabular-nums">
                      {deliveryQuote.distanceKm > 0
                        ? `${deliveryQuote.distanceKm.toFixed(1)} km · ~${routeMetrics.etaMinutes} min (${
                            routeMetrics.source === 'google_routes' ? 'Google Routes' : 'estimate'
                          })`
                        : ''}
                    </span>
                  </div>

                  <DeliveryLocationPickerMap
                    branchCoords={selectedBranch.coords}
                    branchLabel={lang === 'ar' ? selectedBranch.labelAr : selectedBranch.labelEn}
                    customerCoords={customerCoords}
                    onSelectCoords={(coords) => {
                      setCustomerCoords(coords);
                      setDeliveryAddress(
                        `Pinned (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`
                      );
                    }}
                    onRouteMetrics={setRouteMetrics}
                    lang={lang}
                    mapsAvailable={mapsAvailable}
                  />

                  <div className="flex flex-wrap gap-1.5">
                    {DEMO_CUSTOMER_PRESETS.map((preset) => (
                      <button
                        key={preset.labelEn}
                        type="button"
                        onClick={() => handleSelectPreset(preset)}
                        className="px-2.5 py-1 rounded-md border border-[#dce2e0] text-[11px] text-[#445156] hover:border-[#2d6a5c] hover:bg-[#f2f7f5] transition-colors"
                      >
                        <MapPin className="w-3 h-3 inline me-1 text-[#2d6a5c]" />
                        {lang === 'ar' ? preset.labelAr : preset.labelEn}
                      </button>
                    ))}
                  </div>

                  <input
                    type="text"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder={
                      lang === 'ar'
                        ? 'تفاصيل العنوان (الشارع، المبنى، الشقة)'
                        : 'Street, building, floor notes'
                    }
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#d6dedb] focus:outline-none focus:ring-2 focus:ring-[#2d6a5c]/30"
                  />

                  {!deliveryQuote.deliverable && (
                    <div className="flex items-start gap-2 p-3 rounded-lg bg-[#fdf1ef] border border-[#f2c8c2] text-[#9b2c20] text-xs">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        {lang === 'ar' ? deliveryQuote.reasonAr : deliveryQuote.reasonEn}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Payment Sandbox */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5d6b70]">
                    {lang === 'ar' ? '4. طريقة الدفع (محاكاة تجريبية)' : '4. Payment method (Sandbox simulation)'}
                  </h3>
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#2d6a5c]">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {lang === 'ar' ? 'لا يتم حفظ بطاقات' : 'Zero PAN/CVV stored'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    { id: 'cash_on_delivery' as PaymentMethod, en: 'Cash on Delivery (Demo)', ar: 'دفع عند الاستلام (تجريبي)' },
                    { id: 'cliq_sandbox' as PaymentMethod, en: 'CliQ Jordan (Sandbox)', ar: 'كليك الأردن (تجريبي)' },
                    { id: 'visa_sandbox' as PaymentMethod, en: 'Visa (Sandbox)', ar: 'فيزا (محاكاة)' },
                    { id: 'mastercard_sandbox' as PaymentMethod, en: 'Mastercard (Sandbox)', ar: 'ماستركارد (محاكاة)' },
                  ].map((pm) => {
                    const active = paymentMethod === pm.id;
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setPaymentMethod(pm.id)}
                        className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-sm text-start transition-colors ${
                          active
                            ? 'border-[#2d6a5c] bg-[#f1f7f5] font-medium text-[#161d21]'
                            : 'border-[#dce2e0] text-[#4a575c] hover:bg-[#f7f9f8]'
                        }`}
                      >
                        <CreditCard className="w-4 h-4 text-[#2d6a5c] shrink-0" />
                        <span>{lang === 'ar' ? pm.ar : pm.en}</span>
                      </button>
                    );
                  })}
                </div>

                {paymentMethod !== 'cash_on_delivery' && (
                  <div className="p-3.5 rounded-xl border border-[#e3e7e6] bg-[#fafbfa] space-y-2">
                    <p className="text-xs text-[#4a575c]">
                      {lang === 'ar'
                        ? 'محاكي نتيجة الدفع التجريبي (سيتم الربط لاحقاً مع MEPS / PayTabs / CliQ الرسمي عبر خادم المطعم):'
                        : 'Sandbox outcome simulator (production requires server-side webhooks with restaurant-owned MEPS/PayTabs/CliQ credentials):'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { id: 'succeed', en: 'Simulate Approved', ar: 'محاكاة نجاح' },
                          ...(paymentMethod === 'cliq_sandbox'
                            ? [{ id: 'pending', en: 'Simulate Pending Webhook', ar: 'محاكاة قيد الانتظار' }]
                            : []),
                          { id: 'decline', en: 'Simulate Declined', ar: 'محاكاة رفض' },
                        ] as { id: 'succeed' | 'pending' | 'decline'; en: string; ar: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSimOutcome(opt.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            simOutcome === opt.id
                              ? 'border-[#243640] bg-[#243640] text-white'
                              : 'border-[#dce2e0] bg-white text-[#445156] hover:bg-[#f2f5f4]'
                          }`}
                        >
                          {lang === 'ar' ? opt.ar : opt.en}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    lang === 'ar' ? 'ملاحظات إضافية للطلب (اختياري)' : 'Kitchen or delivery notes (optional)'
                  }
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#d6dedb] focus:outline-none focus:ring-2 focus:ring-[#2d6a5c]/30"
                />
              </div>
            </div>

            {/* Right Summary */}
            <div className="lg:col-span-5 p-6 bg-[#fafbfa] flex flex-col gap-5">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5d6b70] mb-3">
                  {lang === 'ar' ? 'ملخص السعر النهائي' : 'Order review'}
                </h3>
                <ul className="space-y-2 text-sm max-h-48 overflow-y-auto pe-1">
                  {items.map((item) => (
                    <li key={item.cartKey} className="flex justify-between gap-2 text-[#2c383d]">
                      <span className="truncate">
                        {item.quantity}× {lang === 'ar' ? item.nameAr : item.nameEn}{' '}
                        <span className="text-[#68757a] text-xs">
                          ({lang === 'ar' ? item.optionLabelAr : item.optionLabelEn})
                        </span>
                      </span>
                      <span className="tabular-nums whitespace-nowrap font-medium">
                        {formatJd(item.unitPrice * item.quantity)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Promo Code Input */}
              <div className="pt-4 border-t border-[#e3e7e6] space-y-2">
                <label className="text-xs font-medium text-[#445156] flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-[#2d6a5c]" />
                  {lang === 'ar' ? 'كود الخصم (جرّب DEMO10 أو TRY1JD)' : 'Promo code (try DEMO10 or TRY1JD)'}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                    placeholder="DEMO10"
                    className="flex-1 px-3 py-2 text-sm uppercase rounded-lg border border-[#d6dedb] bg-white focus:outline-none focus:ring-2 focus:ring-[#2d6a5c]/30"
                  />
                  <button
                    type="button"
                    onClick={handleApplyPromo}
                    className="px-4 py-2 rounded-lg bg-[#243640] text-white text-xs font-medium hover:bg-[#1a2830]"
                  >
                    {lang === 'ar' ? 'تطبيق' : 'Apply'}
                  </button>
                </div>
                {promoFeedback && (
                  <p
                    className={`text-xs ${
                      promoFeedback.ok ? 'text-[#2d6a5c] font-medium' : 'text-[#b43c2f]'
                    }`}
                  >
                    {promoFeedback.message}
                  </p>
                )}
              </div>

              {/* Totals */}
              <div className="pt-4 border-t border-[#e3e7e6] space-y-2 text-sm">
                <div className="flex justify-between text-[#4a575c]">
                  <span>{lang === 'ar' ? 'المجموع الفرعي' : 'Subtotal'}</span>
                  <span className="tabular-nums">{formatJd(subtotal)}</span>
                </div>

                {autoPromo.discountJd > 0 && (
                  <div className="flex justify-between text-[#2d6a5c]">
                    <span className="truncate me-2">
                      {lang === 'ar' ? autoPromo.titleAr : autoPromo.titleEn}
                    </span>
                    <span className="tabular-nums whitespace-nowrap">
                      -{formatJd(autoPromo.discountJd)}
                    </span>
                  </div>
                )}

                {codeDiscount > 0 && appliedCode && (
                  <div className="flex justify-between text-[#2d6a5c]">
                    <span>
                      {lang === 'ar' ? `كود (${appliedCode})` : `Promo (${appliedCode})`}
                    </span>
                    <span className="tabular-nums">-{formatJd(codeDiscount)}</span>
                  </div>
                )}

                <div className="flex justify-between items-start text-[#4a575c]">
                  <div>
                    <span>{lang === 'ar' ? 'رسوم التوصيل' : 'Delivery fee'}</span>
                    <p className="text-[11px] text-[#68757a]">
                      {lang === 'ar' ? deliveryQuote.breakdownAr : deliveryQuote.breakdownEn}
                    </p>
                  </div>
                  <span className="tabular-nums whitespace-nowrap">
                    {fulfillment === 'pickup' ? formatJd(0) : formatJd(deliveryQuote.feeJd)}
                  </span>
                </div>

                <div className="flex items-baseline justify-between pt-3 border-t border-[#dce2e0]">
                  <span className="font-semibold text-[#161d21]">
                    {lang === 'ar' ? 'الإجمالي النهائي' : 'Final total'}
                  </span>
                  <span className="text-2xl font-bold text-[#161d21] tabular-nums">
                    {formatJd(finalTotal)}
                  </span>
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-lg bg-[#fdf1ef] border border-[#f2c8c2] text-xs text-[#9b2c20]">
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                disabled={submitting || (fulfillment === 'delivery' && !deliveryQuote.deliverable)}
                onClick={handlePlaceOrder}
                className="w-full py-3.5 rounded-xl bg-[#2d6a5c] text-white text-sm font-semibold hover:bg-[#215046] transition-colors disabled:opacity-50 mt-auto"
              >
                {submitting
                  ? lang === 'ar'
                    ? 'جارٍ تنفيذ المحاكاة...'
                    : 'Processing sandbox order...'
                  : lang === 'ar'
                  ? `تأكيد الطلب التجريبي (${formatJd(finalTotal)})`
                  : `Confirm demo order (${formatJd(finalTotal)})`}
              </button>

              <p className="text-[11px] text-[#68757a] text-center leading-relaxed">
                {lang === 'ar'
                  ? 'نموذج مستقل غير مصرح به رسمياً. رسوم التوصيل تُثبّت عند تأكيد الطلب.'
                  : 'Unofficial demonstration prototype. Delivery fee is locked upon confirmation.'}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
