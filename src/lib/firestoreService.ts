import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  BLUEPRINT_LIMITS,
  type Category,
  type DeliveryConfig,
  type DeliveryZone,
  type DriverLocationDoc,
  type MenuItem,
  type OrderRecord,
  type OrderStage,
  type PaymentStatus,
  type PromoCode,
  type Promotion,
  type RoleAssignment,
  type SpiceLevel,
  type StoreSettings,
  type UserRole,
} from '../types/menu';
import {
  DEFAULT_DELIVERY_CONFIG,
  DEFAULT_DELIVERY_ZONES,
  DEMO_PROMO_CODES,
  DEMO_PROMOTIONS,
  OFFICIAL_CATEGORIES,
  OFFICIAL_MENU_ITEMS,
  OFFICIAL_STORE_SETTINGS,
} from '../data/officialMenu';
import { auth, db, handleFirestoreError, OperationType, storage } from './firebase';

const GUEST_ORDERS_KEY = 'fluffy-prototype-guest-orders-v1';

function clip(value: string, max: number): string {
  return value.trim().slice(0, max);
}

export function slugifyId(input: string, fallback = 'item'): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, BLUEPRINT_LIMITS.categoryIdMax);
  if (cleaned && BLUEPRINT_LIMITS.idPattern.test(cleaned)) return cleaned;
  return `${fallback}-${Date.now().toString(36)}`;
}

function sanitizeStringArray(arr: string[], maxCount: number, maxLen: number): string[] {
  return arr
    .map((entry) => entry.trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxCount);
}

function sanitizePrice(val: number | null | undefined): number | null {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return null;
  const num = Number(val);
  if (num < 0 || num > 10000) return 0;
  return Math.round(num * 100) / 100;
}

function sanitizeHex(hex: string): string {
  return BLUEPRINT_LIMITS.hexPattern.test(hex.trim()) ? hex.trim() : '#2d6a5c';
}

function sanitizeSpice(arr: SpiceLevel[]): SpiceLevel[] {
  const allowed: SpiceLevel[] = ['Mild', 'Spicy', 'Hot'];
  return Array.from(new Set(arr.filter((s) => allowed.includes(s)))).slice(
    0,
    BLUEPRINT_LIMITS.spiceMaxCount
  );
}

export function formatJd(price: number | null | undefined): string {
  if (price === null || price === undefined || Number.isNaN(price)) return '—';
  return `${price.toFixed(2)} JOD`;
}

// ---------- Guest / Demo Local Orders ----------
export function loadGuestOrders(): OrderRecord[] {
  try {
    const raw = localStorage.getItem(GUEST_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGuestOrder(order: OrderRecord): void {
  const existing = loadGuestOrders().filter((o) => o.orderNumber !== order.orderNumber);
  const updated = [order, ...existing].slice(0, 30);
  try {
    localStorage.setItem(GUEST_ORDERS_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage errors
  }
}

export function updateGuestOrder(
  orderNumber: string,
  patch: Partial<OrderRecord>
): OrderRecord[] {
  const list = loadGuestOrders().map((o) =>
    o.orderNumber === orderNumber ? { ...o, ...patch } : o
  );
  try {
    localStorage.setItem(GUEST_ORDERS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
  return list;
}

// ---------- Role Lookup ----------
export async function fetchUserRole(uid: string): Promise<UserRole> {
  try {
    const snap = await getDoc(doc(db, 'roleAssignments', uid));
    if (snap.exists()) {
      const data = snap.data() as RoleAssignment;
      if (data.active) return data.role;
    }
    const adminSnap = await getDoc(doc(db, 'admins', uid));
    if (adminSnap.exists()) return 'owner';
    return 'customer';
  } catch {
    return 'customer';
  }
}

export function subscribeRoleAssignments(
  onData: (roles: RoleAssignment[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'roleAssignments'), where('role', 'in', ['owner', 'staff', 'driver']), limit(100)),
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as RoleAssignment), id: d.id })));
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, 'roleAssignments');
    }
  );
}

export async function saveRoleAssignment(entry: RoleAssignment): Promise<void> {
  const id = clip(entry.id, 128);
  try {
    await setDoc(doc(db, 'roleAssignments', id), {
      id,
      email: clip(entry.email, 200),
      displayName: clip(entry.displayName, 120) || entry.email,
      role: entry.role,
      active: Boolean(entry.active),
      addedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `roleAssignments/${id}`);
  }
}

export async function removeRoleAssignment(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'roleAssignments', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `roleAssignments/${uid}`);
  }
}

// ---------- Subscriptions ----------
export function subscribeCategories(
  includeInactive: boolean,
  onData: (items: Category[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = includeInactive
    ? query(collection(db, 'categories'), limit(100))
    : query(collection(db, 'categories'), where('active', '==', true), limit(100));

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ ...(d.data() as Category), id: d.id }))
        .sort((a, b) => a.sortOrder - b.sortOrder);
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, 'categories');
    }
  );
}

export function subscribeMenuItems(
  includeUnavailable: boolean,
  onData: (items: MenuItem[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = includeUnavailable
    ? query(collection(db, 'menuItems'), limit(250))
    : query(collection(db, 'menuItems'), where('available', '==', true), limit(250));

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ ...(d.data() as MenuItem), id: d.id }))
        .sort((a, b) => a.sortOrder - b.sortOrder);
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, 'menuItems');
    }
  );
}

export function subscribeStoreSettings(
  onData: (settings: StoreSettings | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'storeSettings', 'default'),
    (snap) => {
      onData(snap.exists() ? (snap.data() as StoreSettings) : null);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, 'storeSettings/default');
    }
  );
}

export function subscribePromotions(
  includeInactive: boolean,
  onData: (list: Promotion[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = includeInactive
    ? query(collection(db, 'promotions'), limit(100))
    : query(collection(db, 'promotions'), where('active', '==', true), limit(100));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ ...(d.data() as Promotion), id: d.id }))),
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, 'promotions');
    }
  );
}

export function subscribePromoCodes(
  includeInactive: boolean,
  onData: (list: PromoCode[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = includeInactive
    ? query(collection(db, 'promoCodes'), limit(100))
    : query(collection(db, 'promoCodes'), where('active', '==', true), limit(100));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ ...(d.data() as PromoCode), id: d.id }))),
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, 'promoCodes');
    }
  );
}

export function subscribeDeliveryConfig(
  onData: (cfg: DeliveryConfig | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'deliveryConfig', 'default'),
    (snap) => onData(snap.exists() ? (snap.data() as DeliveryConfig) : null),
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, 'deliveryConfig/default');
    }
  );
}

export function subscribeDeliveryZones(
  includeInactive: boolean,
  onData: (zones: DeliveryZone[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = includeInactive
    ? query(collection(db, 'deliveryZones'), limit(50))
    : query(collection(db, 'deliveryZones'), where('active', '==', true), limit(50));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ ...(d.data() as DeliveryZone), id: d.id }))),
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, 'deliveryZones');
    }
  );
}

export function subscribeOrders(
  role: UserRole,
  uid: string,
  onData: (orders: OrderRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q =
    role === 'owner' || role === 'staff'
      ? query(collection(db, 'orders'), limit(150))
      : role === 'driver'
      ? query(collection(db, 'orders'), where('assignedDriverId', '==', uid), limit(80))
      : query(collection(db, 'orders'), where('userId', '==', uid), limit(50));

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ ...(d.data() as OrderRecord), id: d.id }))
        .sort((a, b) => {
          const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
          const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
          return tb - ta;
        });
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, 'orders');
    }
  );
}

export function subscribeDriverLocation(
  orderId: string,
  onData: (loc: DriverLocationDoc | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'driverLocations', orderId),
    (snap) => onData(snap.exists() ? (snap.data() as DriverLocationDoc) : null),
    () => onData(null)
  );
}

export async function publishDriverLocation(loc: DriverLocationDoc): Promise<void> {
  try {
    await setDoc(doc(db, 'driverLocations', loc.orderId), {
      orderId: clip(loc.orderId, 128),
      driverId: clip(loc.driverId, 128),
      driverName: clip(loc.driverName, 120),
      lat: loc.lat,
      lng: loc.lng,
      active: loc.active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `driverLocations/${loc.orderId}`);
  }
}

export async function clearDriverLocation(orderId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'driverLocations', orderId));
  } catch {
    // ignore if already removed
  }
}

// ---------- Seeding Official Menu + Prototype Config (Owner Action Only) ----------
export async function seedOfficialMenuToFirestore(): Promise<{
  categoriesCount: number;
  itemsCount: number;
}> {
  const batch = writeBatch(db);
  try {
    batch.set(doc(db, 'storeSettings', 'default'), {
      ...OFFICIAL_STORE_SETTINGS,
      brandNameEn: clip(OFFICIAL_STORE_SETTINGS.brandNameEn, 80),
      brandNameAr: clip(OFFICIAL_STORE_SETTINGS.brandNameAr, 80),
      phone: clip(OFFICIAL_STORE_SETTINGS.phone, 80),
      taxNoticeEn: clip(OFFICIAL_STORE_SETTINGS.taxNoticeEn, 240),
      taxNoticeAr: clip(OFFICIAL_STORE_SETTINGS.taxNoticeAr, 240),
      menuReferenceDate: clip(OFFICIAL_STORE_SETTINGS.menuReferenceDate, 80),
      branches: sanitizeStringArray(OFFICIAL_STORE_SETTINGS.branches, 12, 160),
      currency: 'JOD',
      seeded: true,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'deliveryConfig', 'default'), {
      ...DEFAULT_DELIVERY_CONFIG,
      updatedAt: serverTimestamp(),
    });

    for (const z of DEFAULT_DELIVERY_ZONES) {
      batch.set(doc(db, 'deliveryZones', z.id), z);
    }
    for (const p of DEMO_PROMOTIONS) {
      batch.set(doc(db, 'promotions', p.id), { ...p, updatedAt: serverTimestamp() });
    }
    for (const c of DEMO_PROMO_CODES) {
      batch.set(doc(db, 'promoCodes', c.id), { ...c, updatedAt: serverTimestamp() });
    }

    for (const cat of OFFICIAL_CATEGORIES) {
      batch.set(doc(db, 'categories', cat.id), {
        id: cat.id,
        nameEn: clip(cat.nameEn, BLUEPRINT_LIMITS.categoryNameMax),
        nameAr: clip(cat.nameAr, BLUEPRINT_LIMITS.categoryNameMax),
        descriptionEn: clip(cat.descriptionEn, BLUEPRINT_LIMITS.shortDescMax),
        descriptionAr: clip(cat.descriptionAr, BLUEPRINT_LIMITS.shortDescMax),
        sortOrder: cat.sortOrder,
        active: cat.active,
        source: 'official_menu',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const item of OFFICIAL_MENU_ITEMS) {
      batch.set(doc(db, 'menuItems', item.id), {
        id: item.id,
        categoryId: item.categoryId,
        nameEn: clip(item.nameEn, BLUEPRINT_LIMITS.nameMax),
        nameAr: clip(item.nameAr, BLUEPRINT_LIMITS.nameMax),
        descriptionEn: clip(item.descriptionEn, BLUEPRINT_LIMITS.descMax),
        descriptionAr: clip(item.descriptionAr, BLUEPRINT_LIMITS.descMax),
        ingredientsEn: sanitizeStringArray(item.ingredientsEn, 25, 160),
        ingredientsAr: sanitizeStringArray(item.ingredientsAr, 25, 160),
        imageUrl: clip(item.imageUrl, BLUEPRINT_LIMITS.imageUrlMax),
        swatchHex: sanitizeHex(item.swatchHex),
        pricingMode: item.pricingMode,
        sandwichPrice: sanitizePrice(item.sandwichPrice),
        mealPrice: sanitizePrice(item.mealPrice),
        singlePrice: sanitizePrice(item.singlePrice),
        mealIncludesEn: clip(item.mealIncludesEn, BLUEPRINT_LIMITS.mealIncludesMax),
        mealIncludesAr: clip(item.mealIncludesAr, BLUEPRINT_LIMITS.mealIncludesMax),
        portionLabelEn: clip(item.portionLabelEn, BLUEPRINT_LIMITS.portionLabelMax),
        portionLabelAr: clip(item.portionLabelAr, BLUEPRINT_LIMITS.portionLabelMax),
        spiceOptions: sanitizeSpice(item.spiceOptions),
        allowExtraCrispy: Boolean(item.allowExtraCrispy),
        allowSauceAddon: Boolean(item.allowSauceAddon),
        featured: Boolean(item.featured),
        available: Boolean(item.available),
        source: 'official_menu',
        confirmationStatus: item.confirmationStatus,
        confirmationNoteEn: clip(item.confirmationNoteEn, BLUEPRINT_LIMITS.confirmNoteMax),
        confirmationNoteAr: clip(item.confirmationNoteAr, BLUEPRINT_LIMITS.confirmNoteMax),
        sortOrder: item.sortOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return {
      categoriesCount: OFFICIAL_CATEGORIES.length,
      itemsCount: OFFICIAL_MENU_ITEMS.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch/official-menu-seed');
  }
}

// ---------- Category CRUD ----------
export async function saveCategory(category: Category, isNew: boolean): Promise<void> {
  const id = isNew ? slugifyId(category.id || category.nameEn, 'cat') : category.id;
  try {
    if (isNew) {
      await setDoc(doc(db, 'categories', id), {
        id,
        nameEn: clip(category.nameEn, BLUEPRINT_LIMITS.categoryNameMax) || 'Category',
        nameAr: clip(category.nameAr, BLUEPRINT_LIMITS.categoryNameMax) || 'قسم',
        descriptionEn: clip(category.descriptionEn, BLUEPRINT_LIMITS.shortDescMax),
        descriptionAr: clip(category.descriptionAr, BLUEPRINT_LIMITS.shortDescMax),
        sortOrder: Math.max(0, Math.min(1000, Number(category.sortOrder) || 0)),
        active: Boolean(category.active),
        source: category.source,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'categories', id), {
        nameEn: clip(category.nameEn, BLUEPRINT_LIMITS.categoryNameMax) || 'Category',
        nameAr: clip(category.nameAr, BLUEPRINT_LIMITS.categoryNameMax) || 'قسم',
        descriptionEn: clip(category.descriptionEn, BLUEPRINT_LIMITS.shortDescMax),
        descriptionAr: clip(category.descriptionAr, BLUEPRINT_LIMITS.shortDescMax),
        sortOrder: Math.max(0, Math.min(1000, Number(category.sortOrder) || 0)),
        active: Boolean(category.active),
        source: category.source,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `categories/${id}`);
  }
}

export async function removeCategory(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'categories', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `categories/${id}`);
  }
}

// ---------- Menu Item CRUD ----------
export async function saveMenuItem(item: MenuItem, isNew: boolean): Promise<string> {
  const id = isNew ? slugifyId(item.id || item.nameEn, 'item') : item.id;
  const payloadBase = {
    categoryId: slugifyId(item.categoryId, 'burgers'),
    nameEn: clip(item.nameEn, BLUEPRINT_LIMITS.nameMax) || 'Menu Item',
    nameAr: clip(item.nameAr, BLUEPRINT_LIMITS.nameMax) || 'صنف جديد',
    descriptionEn: clip(item.descriptionEn, BLUEPRINT_LIMITS.descMax),
    descriptionAr: clip(item.descriptionAr, BLUEPRINT_LIMITS.descMax),
    ingredientsEn: sanitizeStringArray(item.ingredientsEn, 25, 160),
    ingredientsAr: sanitizeStringArray(item.ingredientsAr, 25, 160),
    imageUrl: clip(item.imageUrl, BLUEPRINT_LIMITS.imageUrlMax),
    swatchHex: sanitizeHex(item.swatchHex),
    pricingMode: item.pricingMode,
    sandwichPrice: item.pricingMode === 'sandwich_meal' ? sanitizePrice(item.sandwichPrice) : null,
    mealPrice: item.pricingMode === 'sandwich_meal' ? sanitizePrice(item.mealPrice) : null,
    singlePrice: item.pricingMode !== 'sandwich_meal' ? sanitizePrice(item.singlePrice) : null,
    mealIncludesEn: clip(item.mealIncludesEn, BLUEPRINT_LIMITS.mealIncludesMax),
    mealIncludesAr: clip(item.mealIncludesAr, BLUEPRINT_LIMITS.mealIncludesMax),
    portionLabelEn: clip(item.portionLabelEn, BLUEPRINT_LIMITS.portionLabelMax),
    portionLabelAr: clip(item.portionLabelAr, BLUEPRINT_LIMITS.portionLabelMax),
    spiceOptions: sanitizeSpice(item.spiceOptions),
    allowExtraCrispy: Boolean(item.allowExtraCrispy),
    allowSauceAddon: Boolean(item.allowSauceAddon),
    featured: Boolean(item.featured),
    available: Boolean(item.available),
    source: item.source,
    confirmationStatus: item.confirmationStatus,
    confirmationNoteEn: clip(item.confirmationNoteEn, BLUEPRINT_LIMITS.confirmNoteMax),
    confirmationNoteAr: clip(item.confirmationNoteAr, BLUEPRINT_LIMITS.confirmNoteMax),
    sortOrder: Math.max(0, Math.min(5000, Number(item.sortOrder) || 0)),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew) {
      await setDoc(doc(db, 'menuItems', id), { id, ...payloadBase, createdAt: serverTimestamp() });
    } else {
      await updateDoc(doc(db, 'menuItems', id), payloadBase);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `menuItems/${id}`);
  }
}

export async function toggleMenuItemAvailability(id: string, available: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'menuItems', id), { available, updatedAt: serverTimestamp() });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `menuItems/${id}`);
  }
}

export async function removeMenuItem(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'menuItems', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `menuItems/${id}`);
  }
}

// ---------- Promotions & Promo Codes CRUD ----------
export async function savePromotion(promo: Promotion, isNew: boolean): Promise<void> {
  const id = isNew ? slugifyId(promo.id || promo.titleEn, 'promo') : promo.id;
  try {
    await setDoc(doc(db, 'promotions', id), {
      id,
      titleEn: clip(promo.titleEn, 120) || 'Promotion',
      titleAr: clip(promo.titleAr, 120) || 'عرض',
      type: promo.type,
      scope: promo.scope,
      targetId: clip(promo.targetId, 64),
      value: Math.max(0, Math.min(1000, Number(promo.value) || 0)),
      startsAt: clip(promo.startsAt, 20),
      endsAt: clip(promo.endsAt, 20),
      active: Boolean(promo.active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `promotions/${id}`);
  }
}

export async function removePromotion(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'promotions', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `promotions/${id}`);
  }
}

export async function savePromoCode(code: PromoCode, isNew: boolean): Promise<void> {
  const id = isNew ? slugifyId(`code-${code.code}`, 'code') : code.id;
  try {
    await setDoc(doc(db, 'promoCodes', id), {
      id,
      code: clip(code.code, 32).toUpperCase(),
      discountType: code.discountType,
      value: Math.max(0, Math.min(1000, Number(code.value) || 0)),
      minOrderJd: Math.max(0, Number(code.minOrderJd) || 0),
      maxDiscountJd: Math.max(0, Number(code.maxDiscountJd) || 0),
      maxUsage: Math.max(0, Math.round(Number(code.maxUsage) || 0)),
      maxUsagePerCustomer: Math.max(0, Math.round(Number(code.maxUsagePerCustomer) || 0)),
      usedCount: Math.max(0, Math.round(Number(code.usedCount) || 0)),
      expiresAt: clip(code.expiresAt, 20),
      active: Boolean(code.active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `promoCodes/${id}`);
  }
}

export async function removePromoCode(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'promoCodes', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `promoCodes/${id}`);
  }
}

// ---------- Delivery Config & Zones ----------
export async function saveDeliveryConfig(config: DeliveryConfig): Promise<void> {
  try {
    await setDoc(doc(db, 'deliveryConfig', 'default'), {
      mode: config.mode,
      baseFeeJd: Math.max(0, Number(config.baseFeeJd) || 0),
      pricePerKmJd: Math.max(0, Number(config.pricePerKmJd) || 0),
      minFeeJd: Math.max(0, Number(config.minFeeJd) || 0),
      maxFeeJd: Math.max(0, Number(config.maxFeeJd) || 0),
      maxDistanceKm: Math.max(0, Number(config.maxDistanceKm) || 0),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'deliveryConfig/default');
  }
}

export async function saveDeliveryZone(zone: DeliveryZone, isNew: boolean): Promise<void> {
  const id = isNew ? slugifyId(zone.id || zone.nameEn, 'zone') : zone.id;
  try {
    await setDoc(doc(db, 'deliveryZones', id), {
      id,
      nameEn: clip(zone.nameEn, 120) || 'Zone',
      nameAr: clip(zone.nameAr, 120) || 'منطقة',
      fixedFeeJd: Math.max(0, Number(zone.fixedFeeJd) || 0),
      active: Boolean(zone.active),
      centerLat: Number(zone.centerLat) || 31.96,
      centerLng: Number(zone.centerLng) || 35.88,
      radiusKm: Math.max(0.5, Number(zone.radiusKm) || 3),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `deliveryZones/${id}`);
  }
}

export async function removeDeliveryZone(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'deliveryZones', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `deliveryZones/${id}`);
  }
}

// ---------- Store Settings ----------
export async function saveStoreSettings(settings: StoreSettings): Promise<void> {
  try {
    await setDoc(doc(db, 'storeSettings', 'default'), {
      ...settings,
      brandNameEn: clip(settings.brandNameEn, 80) || 'Fluffy Burger',
      brandNameAr: clip(settings.brandNameAr, 80) || 'فلافي برجر',
      phone: clip(settings.phone, 80) || 'DEMO ONLY',
      taxNoticeEn: clip(settings.taxNoticeEn, 240),
      taxNoticeAr: clip(settings.taxNoticeAr, 240),
      menuReferenceDate: clip(settings.menuReferenceDate, 80),
      branches: sanitizeStringArray(settings.branches, 12, 160),
      currency: clip(settings.currency, 10) || 'JOD',
      seeded: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'storeSettings/default');
  }
}

// ---------- Orders ----------
export async function submitOrder(
  order: Omit<OrderRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<OrderRecord> {
  const uid = auth.currentUser?.uid;
  const nowIso = new Date().toISOString();
  const baseRecord: OrderRecord = {
    ...order,
    userId: uid || 'guest-demo',
    isGuestDemo: !uid,
    status: 'received',
    stageTimestamps: { received: nowIso },
  };

  if (!uid) {
    // Guest checkout demo saved locally with full interactive 8-stage tracking
    const localId = `guest-${Date.now().toString(36)}`;
    const guestOrder = { ...baseRecord, id: localId };
    saveGuestOrder(guestOrder);
    return guestOrder;
  }

  const orderId = slugifyId(order.orderNumber, 'ord');
  try {
    await setDoc(doc(db, 'orders', orderId), {
      ...baseRecord,
      summaryText: clip(order.summaryText, BLUEPRINT_LIMITS.summaryTextMax),
      customerName: clip(order.customerName, BLUEPRINT_LIMITS.customerNameMax),
      customerPhone: clip(order.customerPhone, BLUEPRINT_LIMITS.phoneMax),
      orderNumber: clip(order.orderNumber, 40),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ...baseRecord, id: orderId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `orders/${orderId}`);
  }
}

export async function transitionOrder(
  order: OrderRecord,
  newStatus: OrderStage,
  extras?: {
    rejectionReason?: string;
    prepTimeMinutes?: number;
    assignedDriverId?: string;
    assignedDriverName?: string;
    paymentStatus?: PaymentStatus;
    trackingConsentActive?: boolean;
  }
): Promise<void> {
  const nowIso = new Date().toISOString();
  const nextTimestamps = { ...(order.stageTimestamps || {}), [newStatus]: nowIso };

  if (order.isGuestDemo || !order.id || order.id.startsWith('guest-')) {
    updateGuestOrder(order.orderNumber, {
      status: newStatus,
      stageTimestamps: nextTimestamps,
      ...(extras ?? {}),
    });
    return;
  }

  const patch: Record<string, unknown> = {
    status: newStatus,
    stageTimestamps: nextTimestamps,
    updatedAt: serverTimestamp(),
  };
  if (extras?.rejectionReason !== undefined) patch.rejectionReason = clip(extras.rejectionReason, 300);
  if (extras?.prepTimeMinutes !== undefined) patch.prepTimeMinutes = Math.max(0, extras.prepTimeMinutes);
  if (extras?.assignedDriverId !== undefined) patch.assignedDriverId = extras.assignedDriverId;
  if (extras?.assignedDriverName !== undefined) patch.assignedDriverName = extras.assignedDriverName;
  if (extras?.paymentStatus !== undefined) patch.paymentStatus = extras.paymentStatus;
  if (extras?.trackingConsentActive !== undefined) patch.trackingConsentActive = extras.trackingConsentActive;

  try {
    await updateDoc(doc(db, 'orders', order.id), patch);
    if (newStatus === 'delivered' || newStatus === 'cancelled' || newStatus === 'rejected') {
      await clearDriverLocation(order.id);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

// ---------- Image Upload Helper ----------
export async function uploadProductImage(file: File, itemId: string): Promise<string> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64);
  const storageRef = ref(storage, `menu-images/${slugifyId(itemId)}-${Date.now()}-${safeName}`);
  await uploadBytes(storageRef, file, { contentType: file.type || 'image/jpeg' });
  return await getDownloadURL(storageRef);
}
