import {
  type CartItem,
  type DeliveryConfig,
  type DeliveryZone,
  type LatLng,
  type PromoCode,
  type Promotion,
} from '../types/menu';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return round2(R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

export function findMatchingZone(
  coords: LatLng | null,
  zones: DeliveryZone[]
): DeliveryZone | null {
  if (!coords) return null;
  const activeZones = zones.filter((z) => z.active);
  let closest: { zone: DeliveryZone; dist: number } | null = null;
  for (const zone of activeZones) {
    const dist = haversineKm(coords, { lat: zone.centerLat, lng: zone.centerLng });
    if (dist <= zone.radiusKm && (!closest || dist < closest.dist)) {
      closest = { zone, dist };
    }
  }
  return closest?.zone ?? null;
}

export interface DeliveryQuote {
  deliverable: boolean;
  reasonEn?: string;
  reasonAr?: string;
  feeJd: number;
  distanceKm: number;
  zone: DeliveryZone | null;
  breakdownEn: string;
  breakdownAr: string;
}

export function calculateDeliveryQuote(
  config: DeliveryConfig,
  zones: DeliveryZone[],
  customerCoords: LatLng | null,
  roadDistanceKm: number | null
): DeliveryQuote {
  if (!customerCoords) {
    return {
      deliverable: false,
      reasonEn: 'Select a delivery location on the map or choose a test address.',
      reasonAr: 'يرجى تحديد موقع التوصيل على الخريطة أو اختيار عنوان تجريبي.',
      feeJd: 0,
      distanceKm: 0,
      zone: null,
      breakdownEn: 'Location required',
      breakdownAr: 'الموقع مطلوب',
    };
  }

  const dist = roadDistanceKm !== null ? round2(roadDistanceKm) : 0;
  const zone = findMatchingZone(customerCoords, zones);

  if (config.maxDistanceKm > 0 && dist > config.maxDistanceKm) {
    return {
      deliverable: false,
      reasonEn: `Location is ${dist.toFixed(1)} km away (exceeds max delivery distance of ${config.maxDistanceKm} km).`,
      reasonAr: `الموقع يبعد ${dist.toFixed(1)} كم (يتجاوز أقصى مسافة توصيل ${config.maxDistanceKm} كم).`,
      feeJd: 0,
      distanceKm: dist,
      zone,
      breakdownEn: 'Out of delivery range',
      breakdownAr: 'خارج نطاق التوصيل',
    };
  }

  let rawFee = 0;
  let breakdownEn = '';
  let breakdownAr = '';

  if (config.mode === 'fixed_zone') {
    if (!zone) {
      return {
        deliverable: false,
        reasonEn: 'This pin falls outside all active delivery zones.',
        reasonAr: 'هذا الموقع خارج مناطق التوصيل المفعّلة.',
        feeJd: 0,
        distanceKm: dist,
        zone: null,
        breakdownEn: 'Outside active zones',
        breakdownAr: 'خارج المناطق المفعّلة',
      };
    }
    rawFee = zone.fixedFeeJd;
    breakdownEn = `Fixed zone fee (${zone.nameEn})`;
    breakdownAr = `رسوم ثابتة للمنطقة (${zone.nameAr})`;
  } else if (config.mode === 'base_plus_distance') {
    rawFee = config.baseFeeJd + dist * config.pricePerKmJd;
    breakdownEn = `${config.baseFeeJd.toFixed(2)} base + ${dist.toFixed(1)} km × ${config.pricePerKmJd.toFixed(2)} JOD/km`;
    breakdownAr = `${config.baseFeeJd.toFixed(2)} أساسي + ${dist.toFixed(1)} كم × ${config.pricePerKmJd.toFixed(2)} د.أ/كم`;
  } else {
    // Combined zone + distance
    const zoneBase = zone ? zone.fixedFeeJd : config.baseFeeJd;
    rawFee = zoneBase + dist * config.pricePerKmJd;
    breakdownEn = zone
      ? `${zone.fixedFeeJd.toFixed(2)} zone + ${dist.toFixed(1)} km × ${config.pricePerKmJd.toFixed(2)} JOD/km`
      : `${config.baseFeeJd.toFixed(2)} base + ${dist.toFixed(1)} km × ${config.pricePerKmJd.toFixed(2)} JOD/km`;
    breakdownAr = zone
      ? `${zone.fixedFeeJd.toFixed(2)} منطقة + ${dist.toFixed(1)} كم × ${config.pricePerKmJd.toFixed(2)} د.أ/كم`
      : `${config.baseFeeJd.toFixed(2)} أساسي + ${dist.toFixed(1)} كم × ${config.pricePerKmJd.toFixed(2)} د.أ/كم`;
  }

  const clamped = round2(Math.min(config.maxFeeJd, Math.max(config.minFeeJd, rawFee)));
  return {
    deliverable: true,
    feeJd: clamped,
    distanceKm: dist,
    zone,
    breakdownEn,
    breakdownAr,
  };
}

export function evaluateAutoPromotion(
  cart: CartItem[],
  promotions: Promotion[]
): { discountJd: number; titleEn: string; titleAr: string } {
  const today = new Date().toISOString().slice(0, 10);
  let best = { discountJd: 0, titleEn: '', titleAr: '' };

  for (const promo of promotions) {
    if (!promo.active) continue;
    if (promo.startsAt && today < promo.startsAt) continue;
    if (promo.endsAt && today > promo.endsAt) continue;

    const matchingItems = cart.filter((item) => {
      if (promo.scope === 'entire_menu') return true;
      if (promo.scope === 'category') return item.categoryId === promo.targetId;
      return item.itemId === promo.targetId;
    });

    if (matchingItems.length === 0) continue;

    const scopedSubtotal = matchingItems.reduce(
      (sum, item) => sum + item.unitPrice * item.quantity,
      0
    );

    let discount = 0;
    if (promo.type === 'percentage') {
      discount = scopedSubtotal * (Math.min(100, Math.max(0, promo.value)) / 100);
    } else if (promo.type === 'fixed') {
      discount = Math.min(scopedSubtotal, Math.max(0, promo.value));
    } else if (promo.type === 'bogo') {
      for (const item of matchingItems) {
        const freeQty = Math.floor(item.quantity / 2);
        discount += freeQty * item.unitPrice;
      }
    }

    discount = round2(discount);
    if (discount > best.discountJd) {
      best = {
        discountJd: discount,
        titleEn: promo.titleEn,
        titleAr: promo.titleAr,
      };
    }
  }

  return best;
}

const PROMO_USAGE_KEY = 'fluffy-demo-promo-usage-v1';

export function getLocalPromoUsage(code: string): number {
  try {
    const raw = localStorage.getItem(PROMO_USAGE_KEY);
    if (!raw) return 0;
    const map = JSON.parse(raw) as Record<string, number>;
    return map[code.toUpperCase()] || 0;
  } catch {
    return 0;
  }
}

export function incrementLocalPromoUsage(code: string): void {
  try {
    const raw = localStorage.getItem(PROMO_USAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    const key = code.toUpperCase();
    map[key] = (map[key] || 0) + 1;
    localStorage.setItem(PROMO_USAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function validatePromoCode(
  inputCode: string,
  subtotalJd: number,
  codes: PromoCode[]
): {
  valid: boolean;
  discountJd: number;
  codeObj?: PromoCode;
  messageEn: string;
  messageAr: string;
} {
  const normalized = inputCode.trim().toUpperCase();
  if (!normalized) {
    return { valid: false, discountJd: 0, messageEn: 'Enter a promo code.', messageAr: 'أدخل كود الخصم.' };
  }

  const found = codes.find((c) => c.code.toUpperCase() === normalized);
  if (!found || !found.active) {
    return {
      valid: false,
      discountJd: 0,
      messageEn: 'Promo code not found or inactive.',
      messageAr: 'كود الخصم غير موجود أو غير مفعّل.',
    };
  }

  const today = new Date().toISOString().slice(0, 10);
  if (found.expiresAt && today > found.expiresAt) {
    return {
      valid: false,
      discountJd: 0,
      messageEn: 'This promo code has expired.',
      messageAr: 'انتهت صلاحية كود الخصم.',
    };
  }

  if (found.maxUsage > 0 && found.usedCount >= found.maxUsage) {
    return {
      valid: false,
      discountJd: 0,
      messageEn: 'Promo code usage limit reached.',
      messageAr: 'تم استنفاد حد استخدام الكود.',
    };
  }

  const customerUsed = getLocalPromoUsage(found.code);
  if (found.maxUsagePerCustomer > 0 && customerUsed >= found.maxUsagePerCustomer) {
    return {
      valid: false,
      discountJd: 0,
      messageEn: 'You have reached the per-customer usage limit for this code.',
      messageAr: 'لقد وصلت للحد الأقصى لاستخدام هذا الكود.',
    };
  }

  if (subtotalJd < found.minOrderJd) {
    return {
      valid: false,
      discountJd: 0,
      messageEn: `Minimum order of ${found.minOrderJd.toFixed(2)} JOD required.`,
      messageAr: `الحد الأدنى للطلب ${found.minOrderJd.toFixed(2)} د.أ.`,
    };
  }

  let rawDiscount =
    found.discountType === 'percentage'
      ? subtotalJd * (found.value / 100)
      : found.value;
  if (found.maxDiscountJd > 0) {
    rawDiscount = Math.min(rawDiscount, found.maxDiscountJd);
  }
  const discountJd = round2(Math.min(subtotalJd, rawDiscount));

  return {
    valid: true,
    discountJd,
    codeObj: found,
    messageEn: `Applied ${found.code} (-${discountJd.toFixed(2)} JOD)`,
    messageAr: `تم تطبيق ${found.code} (-${discountJd.toFixed(2)} د.أ)`,
  };
}
