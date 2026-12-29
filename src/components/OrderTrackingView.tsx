import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  MapPin,
  Package,
  Search,
  StepForward,
  Truck,
} from 'lucide-react';
import {
  TRACKING_STAGES,
  type DriverLocationDoc,
  type Language,
  type LatLng,
  type OrderRecord,
  type OrderStage,
} from '../types/menu';
import {
  formatJd,
  subscribeDriverLocation,
  transitionOrder,
} from '../lib/firestoreService';
import { formatPaymentStatus } from '../lib/paymentSandbox';
import { LiveTrackingMap, type RouteMetrics } from './MapsWidget';

interface OrderTrackingViewProps {
  orders: OrderRecord[];
  initialOrderNumber?: string;
  lang: Language;
  mapsAvailable: boolean;
  onOrdersChanged: () => void;
}

export function OrderTrackingView({
  orders,
  initialOrderNumber,
  lang,
  mapsAvailable,
  onOrdersChanged,
}: OrderTrackingViewProps) {
  const [searchInput, setSearchInput] = useState(initialOrderNumber || '');
  const [selectedNum, setSelectedNum] = useState(
    initialOrderNumber || orders[0]?.orderNumber || ''
  );
  const [liveDriverLoc, setLiveDriverLoc] = useState<DriverLocationDoc | null>(null);
  const [routeMetrics, setRouteMetrics] = useState<RouteMetrics | null>(null);

  useEffect(() => {
    if (initialOrderNumber) {
      setSelectedNum(initialOrderNumber);
      setSearchInput(initialOrderNumber);
    } else if (!selectedNum && orders[0]?.orderNumber) {
      setSelectedNum(orders[0].orderNumber);
    }
  }, [initialOrderNumber, orders, selectedNum]);

  const activeOrder = useMemo(() => {
    if (!selectedNum) return orders[0] || null;
    return (
      orders.find((o) => o.orderNumber.toUpperCase() === selectedNum.toUpperCase()) ||
      orders[0] ||
      null
    );
  }, [orders, selectedNum]);

  useEffect(() => {
    if (!activeOrder || activeOrder.isGuestDemo || !activeOrder.id) {
      setLiveDriverLoc(null);
      return;
    }
    const activeTransit =
      activeOrder.status === 'driver_assigned' ||
      activeOrder.status === 'picked_up' ||
      activeOrder.status === 'on_the_way';
    if (!activeTransit) {
      setLiveDriverLoc(null);
      return;
    }
    const unsub = subscribeDriverLocation(activeOrder.id, (loc) => {
      setLiveDriverLoc(loc && loc.active ? loc : null);
    });
    return () => unsub();
  }, [activeOrder]);

  const simulatedDriverCoords: LatLng | null = useMemo(() => {
    if (!activeOrder || !activeOrder.customerCoords) return null;
    if (liveDriverLoc) return { lat: liveDriverLoc.lat, lng: liveDriverLoc.lng };
    if (activeOrder.status === 'picked_up') {
      return {
        lat: activeOrder.restaurantCoords.lat + (activeOrder.customerCoords.lat - activeOrder.restaurantCoords.lat) * 0.25,
        lng: activeOrder.restaurantCoords.lng + (activeOrder.customerCoords.lng - activeOrder.restaurantCoords.lng) * 0.25,
      };
    }
    if (activeOrder.status === 'on_the_way') {
      return {
        lat: activeOrder.restaurantCoords.lat + (activeOrder.customerCoords.lat - activeOrder.restaurantCoords.lat) * 0.65,
        lng: activeOrder.restaurantCoords.lng + (activeOrder.customerCoords.lng - activeOrder.restaurantCoords.lng) * 0.65,
      };
    }
    return null;
  }, [activeOrder, liveDriverLoc]);

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = searchInput.trim().toUpperCase();
    if (cleaned) setSelectedNum(cleaned);
  };

  const handleAdvanceGuestDemo = async () => {
    if (!activeOrder || !activeOrder.isGuestDemo) return;
    const idx = TRACKING_STAGES.findIndex((s) => s.key === activeOrder.status);
    if (idx < 0 || idx >= TRACKING_STAGES.length - 1) return;
    const nextStage: OrderStage = TRACKING_STAGES[idx + 1].key;
    await transitionOrder(activeOrder, nextStage, {
      assignedDriverName:
        nextStage === 'driver_assigned' ? 'Test Driver A (Demo)' : activeOrder.assignedDriverName,
      assignedDriverId:
        nextStage === 'driver_assigned' ? 'driver-test-1' : activeOrder.assignedDriverId,
      trackingConsentActive: nextStage === 'picked_up' || nextStage === 'on_the_way',
    });
    onOrdersChanged();
  };

  const currentStageIndex = activeOrder
    ? TRACKING_STAGES.findIndex((s) => s.key === activeOrder.status)
    : -1;

  return (
    <section
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#e3e7e6]">
        <div>
          <p className="text-xs uppercase tracking-wider text-[#2d6a5c] font-semibold">
            {lang === 'ar' ? 'تتبع مباشر (نموذج تجريبي)' : 'Live order tracking (Demo)'}
          </p>
          <h1 className="font-display text-3xl font-bold text-[#161d21] mt-1">
            {lang === 'ar' ? 'حالة طلبك' : 'Track your order'}
          </h1>
          <p className="text-sm text-[#5d6b70] mt-1">
            {lang === 'ar'
              ? 'تابع جميع مراحل الطلب الثماني من الاستلام وحتى التسليم.'
              : 'Follow all 8 stages from order confirmation to delivery completion.'}
          </p>
        </div>

        <form onSubmit={handleLookup} className="flex gap-2 w-full md:w-auto">
          <div className="relative flex-1 md:w-64">
            <Search className="w-4 h-4 text-[#7a878b] absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={lang === 'ar' ? 'DEMO-123456' : 'Order ref (e.g. DEMO-123456)'}
              className="w-full ps-9 pe-3 py-2 text-sm rounded-lg border border-[#d6dedb] bg-white focus:outline-none focus:ring-2 focus:ring-[#2d6a5c]/30"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#243640] text-white text-sm font-medium hover:bg-[#1a2830] whitespace-nowrap"
          >
            {lang === 'ar' ? 'بحث' : 'Lookup'}
          </button>
        </form>
      </div>

      {orders.length === 0 ? (
        <div className="bg-white border border-[#e3e7e6] rounded-2xl p-12 text-center space-y-3">
          <Package className="w-10 h-10 mx-auto text-[#aeb9b5]" strokeWidth={1.5} />
          <h2 className="text-lg font-semibold text-[#161d21]">
            {lang === 'ar' ? 'لا توجد طلبات تجريبية حالياً' : 'No demo orders yet'}
          </h2>
          <p className="text-sm text-[#5d6b70] max-w-md mx-auto">
            {lang === 'ar'
              ? 'أضف وجبة إلى السلة وأكمل الدفع التجريبي (كضيف) لتجربة شاشة التتبع والخريطة مباشرة.'
              : 'Add items to your bag and complete guest sandbox checkout to preview the live 8-stage timeline and map.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Order Picker List */}
          <div className="lg:col-span-4 space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#5d6b70] px-1">
              {lang === 'ar' ? 'طلباتك الأخيرة' : 'Recent orders'}
            </h2>
            {orders.map((ord) => {
              const isSelected = activeOrder?.orderNumber === ord.orderNumber;
              return (
                <button
                  key={ord.orderNumber}
                  type="button"
                  onClick={() => {
                    setSelectedNum(ord.orderNumber);
                    setSearchInput(ord.orderNumber);
                  }}
                  className={`w-full text-start p-4 rounded-xl border transition-colors ${
                    isSelected
                      ? 'border-[#2d6a5c] bg-[#f1f7f5]'
                      : 'border-[#e3e7e6] bg-white hover:bg-[#fafbfa]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-[#161d21] tabular-nums">
                      {ord.orderNumber}
                    </span>
                    <span className="text-xs font-semibold text-[#2d6a5c] tabular-nums">
                      {formatJd(ord.totalJd)}
                    </span>
                  </div>
                  <p className="text-xs text-[#5d6b70] mt-1">
                    {ord.fulfillment === 'delivery'
                      ? lang === 'ar'
                        ? 'توصيل'
                        : 'Delivery'
                      : lang === 'ar'
                      ? 'استلام من الفرع'
                      : 'Pickup'}{' '}
                    · {ord.isGuestDemo ? 'Guest Demo' : 'Saved Order'}
                  </p>
                  <p className="text-xs font-medium text-[#243640] mt-1 capitalize">
                    {ord.status.replace(/_/g, ' ')}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Active Order Detail */}
          {activeOrder && (
            <div className="lg:col-span-8 bg-white border border-[#e3e7e6] rounded-2xl p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#eef1f0]">
                <div>
                  <p className="text-xs text-[#5d6b70]">
                    {activeOrder.branch} ·{' '}
                    {activeOrder.isGuestDemo
                      ? lang === 'ar'
                        ? 'طلب ضيف تجريبي'
                        : 'Guest Demo Order'
                      : lang === 'ar'
                      ? 'طلب مسجل'
                      : 'Firestore Order'}
                  </p>
                  <h2 className="text-2xl font-bold text-[#161d21] tabular-nums mt-0.5">
                    {activeOrder.orderNumber}
                  </h2>
                  <p className="text-xs text-[#2d6a5c] font-medium mt-1">
                    {formatPaymentStatus(activeOrder.paymentStatus, lang)} ·{' '}
                    <span className="font-mono text-[#5d6b70]">{activeOrder.sandboxPaymentRef}</span>
                  </p>
                </div>

                {activeOrder.isGuestDemo &&
                  currentStageIndex >= 0 &&
                  currentStageIndex < TRACKING_STAGES.length - 1 && (
                    <button
                      type="button"
                      onClick={handleAdvanceGuestDemo}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2d6a5c] text-white text-xs font-medium hover:bg-[#215046]"
                    >
                      <StepForward className="w-3.5 h-3.5" />
                      {lang === 'ar' ? 'تقديم المرحلة (تجريبي)' : 'Advance demo stage'}
                    </button>
                  )}
              </div>

              {/* Rejected Banner */}
              {(activeOrder.status === 'rejected' || activeOrder.status === 'cancelled') && (
                <div className="flex items-start gap-2.5 p-4 rounded-xl bg-[#fdf1ef] border border-[#f2c8c2] text-[#9b2c20] text-sm">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">
                      {activeOrder.status === 'rejected'
                        ? lang === 'ar'
                          ? 'تم رفض الطلب'
                          : 'Order rejected by restaurant'
                        : lang === 'ar'
                        ? 'تم إلغاء الطلب'
                        : 'Order cancelled'}
                    </p>
                    {activeOrder.rejectionReason && (
                      <p className="text-xs mt-1">{activeOrder.rejectionReason}</p>
                    )}
                  </div>
                </div>
              )}

              {/* 8-Stage Timeline */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5d6b70]">
                    {lang === 'ar' ? 'مراحل الطلب' : 'Order lifecycle (8 stages)'}
                  </h3>
                  <span className="text-xs text-[#5d6b70] flex items-center gap-1 tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-[#2d6a5c]" />
                    {lang === 'ar'
                      ? `الوقت المتوقع: ~${routeMetrics?.etaMinutes ?? activeOrder.etaMinutes} دقيقة`
                      : `Est. time: ~${routeMetrics?.etaMinutes ?? activeOrder.etaMinutes} min`}
                  </span>
                </div>

                <ol className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {TRACKING_STAGES.map((stage, idx) => {
                    const completed = currentStageIndex >= 0 && idx < currentStageIndex;
                    const current = idx === currentStageIndex;
                    const ts = activeOrder.stageTimestamps?.[stage.key];
                    return (
                      <li
                        key={stage.key}
                        className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-sm ${
                          current
                            ? 'border-[#2d6a5c] bg-[#f1f7f5] font-semibold text-[#161d21]'
                            : completed
                            ? 'border-[#dce2e0] bg-white text-[#2d6a5c]'
                            : 'border-[#eef1f0] bg-[#fafbfa] text-[#7a878b]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center text-xs shrink-0 ${
                              current
                                ? 'bg-[#2d6a5c] text-white'
                                : completed
                                ? 'bg-[#e3f1ec] text-[#2d6a5c]'
                                : 'bg-[#eef1f0] text-[#7a878b]'
                            }`}
                          >
                            {completed ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                          </span>
                          <span className="truncate">
                            {lang === 'ar' ? stage.labelAr : stage.labelEn}
                          </span>
                        </div>
                        {ts && (
                          <span className="text-[11px] font-normal tabular-nums text-[#68757a] shrink-0">
                            {new Date(ts).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>

              {/* Map Tracking */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5d6b70] flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-[#2d6a5c]" />
                    {lang === 'ar' ? 'خريطة المسار والتوصيل' : 'Delivery route map'}
                  </h3>
                  {routeMetrics && (
                    <span className="text-xs text-[#4a575c] tabular-nums">
                      {routeMetrics.distanceKm.toFixed(1)} km · ~{routeMetrics.etaMinutes} min
                      {activeOrder.assignedDriverName ? ` · ${activeOrder.assignedDriverName}` : ''}
                    </span>
                  )}
                </div>

                <LiveTrackingMap
                  restaurantCoords={activeOrder.restaurantCoords}
                  customerCoords={activeOrder.customerCoords}
                  driverCoords={simulatedDriverCoords}
                  driverLabel={activeOrder.assignedDriverName || 'Demo Driver'}
                  onRouteMetrics={setRouteMetrics}
                  lang={lang}
                  mapsAvailable={mapsAvailable}
                />

                {activeOrder.fulfillment === 'delivery' && (
                  <p className="text-xs text-[#68757a] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {activeOrder.deliveryAddress}
                      {activeOrder.status === 'delivered'
                        ? lang === 'ar'
                          ? ' · تم إيقاف تتبع الموقع تلقائياً بعد التسليم.'
                          : ' · Live driver location sharing stopped automatically upon delivery.'
                        : ''}
                    </span>
                  </p>
                )}
              </div>

              {/* Order Summary Breakdown */}
              <div className="pt-4 border-t border-[#eef1f0] grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[#5d6b70]">
                    {lang === 'ar' ? 'الأصناف' : 'Items'}
                  </h3>
                  <ul className="space-y-1 text-[#2c383d]">
                    {activeOrder.items.map((it, i) => (
                      <li key={i} className="flex justify-between gap-2">
                        <span className="truncate">
                          {it.quantity}× {lang === 'ar' ? it.nameAr : it.nameEn}
                        </span>
                        <span className="tabular-nums text-[#5d6b70]">
                          {formatJd(it.unitPrice * it.quantity)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[#5d6b70]">
                    {lang === 'ar' ? 'تفاصيل الفاتورة (مثبتة عند التأكيد)' : 'Locked pricing summary'}
                  </h3>
                  <div className="flex justify-between text-[#4a575c]">
                    <span>{lang === 'ar' ? 'المجموع الفرعي' : 'Subtotal'}</span>
                    <span className="tabular-nums">{formatJd(activeOrder.subtotalJd)}</span>
                  </div>
                  {activeOrder.promoDiscountJd > 0 && (
                    <div className="flex justify-between text-[#2d6a5c]">
                      <span>{lang === 'ar' ? 'الخصم' : 'Discounts'}</span>
                      <span className="tabular-nums">-{formatJd(activeOrder.promoDiscountJd)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#4a575c]">
                    <span>{lang === 'ar' ? 'رسوم التوصيل (مثبتة)' : 'Delivery fee (locked)'}</span>
                    <span className="tabular-nums">{formatJd(activeOrder.deliveryFeeJd)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-[#161d21] pt-1.5 border-t border-[#e8eceb]">
                    <span>{lang === 'ar' ? 'الإجمالي' : 'Total'}</span>
                    <span className="tabular-nums">{formatJd(activeOrder.totalJd)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
