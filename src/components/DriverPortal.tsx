import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Navigation,
  Radio,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import type { Language, OrderRecord } from '../types/menu';
import {
  clearDriverLocation,
  formatJd,
  publishDriverLocation,
  transitionOrder,
} from '../lib/firestoreService';

interface DriverPortalProps {
  orders: OrderRecord[];
  driverUid: string;
  driverName: string;
  lang: Language;
  isDemoPreview?: boolean;
  onOrdersChanged: () => void;
}

export function DriverPortal({
  orders,
  driverUid,
  driverName,
  lang,
  isDemoPreview = false,
  onOrdersChanged,
}: DriverPortalProps) {
  const [sharingOrderId, setSharingOrderId] = useState<string | null>(null);
  const [simProgress, setSimProgress] = useState<Record<string, number>>({});
  const [consentError, setConsentError] = useState('');
  const watchIdRef = useRef<number | null>(null);
  const simTimerRef = useRef<number | null>(null);

  const stopAllSharing = async (orderId?: string) => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    if (orderId && !orderId.startsWith('guest-')) {
      await clearDriverLocation(orderId);
    }
    setSharingOrderId(null);
  };

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      if (simTimerRef.current !== null) {
        window.clearInterval(simTimerRef.current);
      }
    };
  }, []);

  const assignedOrders = orders.filter((o) => {
    if (o.fulfillment !== 'delivery') return false;
    if (o.status === 'delivered' || o.status === 'rejected' || o.status === 'cancelled') {
      return false;
    }
    if (isDemoPreview) return true;
    return o.assignedDriverId === driverUid;
  });

  const startLiveGps = async (order: OrderRecord) => {
    setConsentError('');
    if (!order.id) return;
    if (!navigator.geolocation) {
      setConsentError(
        lang === 'ar'
          ? 'المتصفح لا يدعم GPS. يمكنك تجربة زر المحاكاة التجريبية بدلاً من ذلك.'
          : 'Browser GPS unavailable. Use Simulated Test Route instead.'
      );
      return;
    }
    await stopAllSharing();
    setSharingOrderId(order.id);
    if (!order.isGuestDemo) {
      await transitionOrder(order, order.status, { trackingConsentActive: true });
    }
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (order.isGuestDemo || !order.id) return;
        void publishDriverLocation({
          orderId: order.id,
          driverId: driverUid,
          driverName,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          active: true,
        });
      },
      () => {
        setConsentError(
          lang === 'ar'
            ? 'تم رفض صلاحية الموقع. تم إيقاف المشاركة.'
            : 'Location permission declined. Sharing stopped.'
        );
        void stopAllSharing(order.id);
      },
      { enableHighAccuracy: false, maximumAge: 10000 }
    );
  };

  const startSimulatedRoute = async (order: OrderRecord) => {
    if (!order.id || !order.customerCoords) return;
    await stopAllSharing();
    setSharingOrderId(order.id);
    let step = simProgress[order.id] ?? 0.2;
    simTimerRef.current = window.setInterval(() => {
      step = Math.min(0.95, step + 0.15);
      setSimProgress((prev) => ({ ...prev, [order.id!]: step }));
      const lat =
        order.restaurantCoords.lat +
        (order.customerCoords!.lat - order.restaurantCoords.lat) * step;
      const lng =
        order.restaurantCoords.lng +
        (order.customerCoords!.lng - order.restaurantCoords.lng) * step;
      if (!order.isGuestDemo && order.id) {
        void publishDriverLocation({
          orderId: order.id,
          driverId: driverUid,
          driverName,
          lat,
          lng,
          active: true,
        });
      }
      if (step >= 0.95 && simTimerRef.current !== null) {
        window.clearInterval(simTimerRef.current);
        simTimerRef.current = null;
      }
    }, 2500);
  };

  const handleTransition = async (
    order: OrderRecord,
    next: 'picked_up' | 'on_the_way' | 'delivered'
  ) => {
    if (next === 'delivered' && order.id) {
      await stopAllSharing(order.id);
    }
    await transitionOrder(order, next, {
      assignedDriverId: order.assignedDriverId || driverUid,
      assignedDriverName: order.assignedDriverName || driverName,
      trackingConsentActive: next === 'delivered' ? false : sharingOrderId === order.id,
    });
    onOrdersChanged();
  };

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#e3e7e6]">
        <div>
          <h2 className="text-xl font-semibold text-[#161d21] flex items-center gap-2">
            <Truck className="w-5 h-5 text-[#2d6a5c]" />
            {lang === 'ar' ? 'واجهة السائق والتوصيل' : 'Driver Delivery Portal'}
          </h2>
          <p className="text-xs text-[#5d6b70] mt-1">
            {driverName}
            {isDemoPreview ? ' · Preview Mode' : ''}
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-[#2d6a5c] bg-[#f1f7f5] px-3 py-1.5 rounded-lg border border-[#d6e8e1]">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            {lang === 'ar'
              ? 'مشاركة الموقع بموافقة صريحة فقط وتتوقف عند التسليم'
              : 'Opt-in GPS sharing only — auto-stops on delivery'}
          </span>
        </div>
      </div>

      {consentError && (
        <div className="p-3 rounded-lg bg-[#fcf6e8] border border-[#ebd7a7] text-xs text-[#6d4a00]">
          {consentError}
        </div>
      )}

      {assignedOrders.length === 0 ? (
        <div className="bg-white border border-[#e3e7e6] rounded-xl p-10 text-center space-y-2">
          <Truck className="w-8 h-8 mx-auto text-[#aeb9b5]" />
          <p className="text-sm font-medium text-[#161d21]">
            {lang === 'ar' ? 'لا توجد توصيلات نشطة حالياً' : 'No active deliveries assigned'}
          </p>
          <p className="text-xs text-[#68757a]">
            {lang === 'ar'
              ? 'عند إسناد طلب توصيل من لوحة الإدارة سيظهر هنا.'
              : 'Orders assigned from the Staff Queue will appear here for pickup and delivery.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {assignedOrders.map((order) => {
            const isSharing = sharingOrderId === order.id;
            const navUrl = order.customerCoords
              ? `https://www.google.com/maps/dir/?api=1&destination=${order.customerCoords.lat},${order.customerCoords.lng}&travelmode=driving`
              : '';
            return (
              <div
                key={order.orderNumber}
                className="bg-white border border-[#e3e7e6] rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-[#161d21] tabular-nums">
                      {order.orderNumber}{' '}
                      <span className="font-normal text-[#5d6b70] capitalize">
                        · {order.status.replace(/_/g, ' ')}
                      </span>
                    </p>
                    <p className="text-xs text-[#4a575c] mt-1">
                      {order.customerName} · {order.customerPhone}
                    </p>
                    <p className="text-xs text-[#5d6b70] mt-0.5">{order.deliveryAddress}</p>
                  </div>
                  <div className="text-end">
                    <p className="text-base font-semibold text-[#161d21] tabular-nums">
                      {formatJd(order.totalJd)}
                    </p>
                    <p className="text-xs text-[#5d6b70] tabular-nums">
                      {order.distanceKm.toFixed(1)} km · ~{order.etaMinutes} min
                    </p>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#eef1f0]">
                  {order.status !== 'picked_up' && order.status !== 'on_the_way' && (
                    <button
                      type="button"
                      onClick={() => handleTransition(order, 'picked_up')}
                      className="px-3.5 py-2 rounded-lg bg-[#243640] text-white text-xs font-medium hover:bg-[#1a2830]"
                    >
                      {lang === 'ar' ? 'تم الاستلام من المطعم' : 'Mark picked up'}
                    </button>
                  )}
                  {order.status === 'picked_up' && (
                    <button
                      type="button"
                      onClick={() => handleTransition(order, 'on_the_way')}
                      className="px-3.5 py-2 rounded-lg bg-[#c85a2b] text-white text-xs font-medium hover:bg-[#a9481f]"
                    >
                      {lang === 'ar' ? 'في الطريق للعميل' : 'Start delivery'}
                    </button>
                  )}
                  {(order.status === 'picked_up' ||
                    order.status === 'on_the_way' ||
                    order.status === 'driver_assigned') && (
                    <button
                      type="button"
                      onClick={() => handleTransition(order, 'delivered')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2d6a5c] text-white text-xs font-medium hover:bg-[#215046]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {lang === 'ar' ? 'تأكيد التسليم وإيقاف التتبع' : 'Mark delivered'}
                    </button>
                  )}

                  {navUrl && (
                    <a
                      href={navUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#dce2e0] text-xs font-medium text-[#161d21] hover:bg-[#f2f5f4]"
                    >
                      <Navigation className="w-3.5 h-3.5 text-[#2d6a5c]" />
                      {lang === 'ar' ? 'فتح الاتجاهات' : 'Google Maps Directions'}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                {/* Explicit GPS consent controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-[#fafbfa] border border-[#e8eceb]">
                  <p className="text-xs text-[#4a575c] flex items-center gap-1.5">
                    <Radio
                      className={`w-3.5 h-3.5 ${isSharing ? 'text-[#c85a2b]' : 'text-[#7a878b]'}`}
                    />
                    {isSharing
                      ? lang === 'ar'
                        ? 'مشاركة الموقع نشطة لهذا الطلب فقط'
                        : 'Location sharing active for this delivery'
                      : lang === 'ar'
                      ? 'الموقع غير مشارك حالياً'
                      : 'Location sharing is off'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {isSharing ? (
                      <button
                        type="button"
                        onClick={() => void stopAllSharing(order.id)}
                        className="px-3 py-1.5 rounded-md border border-[#d6dedb] bg-white text-xs font-medium text-[#b43c2f] hover:bg-[#fdf1ef]"
                      >
                        {lang === 'ar' ? 'إيقاف المشاركة' : 'Stop sharing'}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => void startSimulatedRoute(order)}
                          className="px-3 py-1.5 rounded-md border border-[#d6dedb] bg-white text-xs font-medium text-[#161d21] hover:bg-[#f2f5f4]"
                        >
                          {lang === 'ar' ? 'محاكاة مسار تجريبي' : 'Simulate test route'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void startLiveGps(order)}
                          className="px-3 py-1.5 rounded-md bg-[#2d6a5c] text-white text-xs font-medium hover:bg-[#215046]"
                        >
                          {lang === 'ar' ? 'أوافق على مشاركة GPS' : 'Consent & share GPS'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
