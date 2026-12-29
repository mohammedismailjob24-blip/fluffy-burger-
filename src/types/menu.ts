export type Language = 'en' | 'ar';

export type ItemSource = 'official_menu' | 'custom_addition';

export type PricingMode = 'sandwich_meal' | 'single' | 'combo_pack';

export type SpiceLevel = 'Mild' | 'Spicy' | 'Hot';

export type ConfirmationStatus = 'verified' | 'needs_confirmation';

export type UserRole = 'owner' | 'staff' | 'driver' | 'customer';

export type OrderStage =
  | 'received'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'driver_assigned'
  | 'picked_up'
  | 'on_the_way'
  | 'delivered'
  | 'rejected'
  | 'cancelled';

export const TRACKING_STAGES: {
  key: OrderStage;
  labelEn: string;
  labelAr: string;
}[] = [
  { key: 'received', labelEn: 'Order received', labelAr: 'تم استلام الطلب' },
  { key: 'confirmed', labelEn: 'Restaurant confirmation', labelAr: 'تأكيد المطعم' },
  { key: 'preparing', labelEn: 'Preparing', labelAr: 'قيد التحضير' },
  { key: 'ready', labelEn: 'Ready', labelAr: 'جاهز' },
  { key: 'driver_assigned', labelEn: 'Driver assigned', labelAr: 'تم تعيين السائق' },
  { key: 'picked_up', labelEn: 'Picked up', labelAr: 'تم الاستلام من المطعم' },
  { key: 'on_the_way', labelEn: 'On the way', labelAr: 'في الطريق إليك' },
  { key: 'delivered', labelEn: 'Delivered', labelAr: 'تم التوصيل' },
];

export type PaymentMethod =
  | 'cash_on_delivery'
  | 'visa_sandbox'
  | 'mastercard_sandbox'
  | 'cliq_sandbox';

export type PaymentStatus =
  | 'pending_cod'
  | 'simulated_paid'
  | 'simulated_pending_cliq'
  | 'simulated_failed'
  | 'simulated_refunded';

export type PromotionType =
  | 'percentage'
  | 'fixed'
  | 'bogo';

export type PromotionScope =
  | 'entire_menu'
  | 'category'
  | 'product';

export type DeliveryPricingMode =
  | 'fixed_zone'
  | 'base_plus_distance'
  | 'combined';

export interface LatLng {
  lat: number;
  lng: number;
}

export const BLUEPRINT_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  hexPattern: /^#[0-9a-fA-F]{6}$/,
  categoryIdMax: 64,
  nameMax: 120,
  categoryNameMax: 80,
  shortDescMax: 240,
  descMax: 600,
  ingredientMaxCount: 25,
  ingredientMaxLen: 160,
  imageUrlMax: 1024,
  mealIncludesMax: 300,
  portionLabelMax: 120,
  spiceMaxCount: 5,
  confirmNoteMax: 400,
  phoneMax: 40,
  branchMaxCount: 12,
  branchMaxLen: 160,
  customerNameMax: 120,
  notesMax: 400,
  summaryTextMax: 2400,
} as const;

export interface Category {
  id: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  sortOrder: number;
  active: boolean;
  source: ItemSource;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  ingredientsEn: string[];
  ingredientsAr: string[];
  imageUrl: string;
  swatchHex: string;
  pricingMode: PricingMode;
  sandwichPrice: number | null;
  mealPrice: number | null;
  singlePrice: number | null;
  mealIncludesEn: string;
  mealIncludesAr: string;
  portionLabelEn: string;
  portionLabelAr: string;
  spiceOptions: SpiceLevel[];
  allowExtraCrispy: boolean;
  allowSauceAddon: boolean;
  featured?: boolean;
  available: boolean;
  source: ItemSource;
  confirmationStatus: ConfirmationStatus;
  confirmationNoteEn: string;
  confirmationNoteAr: string;
  sortOrder: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StoreSettings {
  brandNameEn: string;
  brandNameAr: string;
  phone: string;
  taxNoticeEn: string;
  taxNoticeAr: string;
  menuReferenceDate: string;
  branches: string[];
  currency: string;
  seeded: boolean;
  prototypeMode?: boolean;
  heroTitleEn?: string;
  heroTitleAr?: string;
  heroSubtitleEn?: string;
  heroSubtitleAr?: string;
  promoBannerEn?: string;
  promoBannerAr?: string;
  openingHoursEn?: string;
  openingHoursAr?: string;
  demoEmail?: string;
  instagramHandle?: string;
  facebookUrl?: string;
  updatedAt?: unknown;
}

export interface Promotion {
  id: string;
  titleEn: string;
  titleAr: string;
  type: PromotionType;
  scope: PromotionScope;
  targetId: string; // categoryId or itemId when scoped
  value: number; // percent (0-100) or fixed JOD
  startsAt: string; // ISO date string YYYY-MM-DD
  endsAt: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PromoCode {
  id: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  value: number;
  minOrderJd: number;
  maxDiscountJd: number;
  maxUsage: number;
  maxUsagePerCustomer: number;
  usedCount: number;
  expiresAt: string; // YYYY-MM-DD
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DeliveryZone {
  id: string;
  nameEn: string;
  nameAr: string;
  fixedFeeJd: number;
  active: boolean;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
}

export interface DeliveryConfig {
  mode: DeliveryPricingMode;
  baseFeeJd: number;
  pricePerKmJd: number;
  minFeeJd: number;
  maxFeeJd: number;
  maxDistanceKm: number;
  updatedAt?: unknown;
}

export interface DriverProfile {
  id: string;
  name: string;
  phone: string;
  vehicleLabel: string;
  active: boolean;
  isTestDriver: boolean;
}

export interface RoleAssignment {
  id: string;
  email: string;
  displayName: string;
  role: Exclude<UserRole, 'customer'>;
  active: boolean;
  addedAt?: unknown;
}

export interface CartItem {
  cartKey: string;
  itemId: string;
  categoryId: string;
  nameEn: string;
  nameAr: string;
  imageUrl: string;
  swatchHex: string;
  optionType: 'sandwich' | 'meal' | 'single' | 'combo';
  optionLabelEn: string;
  optionLabelAr: string;
  unitPrice: number;
  quantity: number;
  selectedSpice?: SpiceLevel;
  extraCrispyCount: number;
  extraSauces: { id: string; nameEn: string; nameAr: string; price: number }[];
  notes?: string;
}

export interface OrderRecord {
  id?: string;
  orderNumber: string;
  userId: string;
  isGuestDemo: boolean;
  fulfillment: 'delivery' | 'pickup';
  customerName: string;
  customerPhone: string;
  branch: string;
  deliveryAddress: string;
  deliveryZoneName: string;
  customerCoords: LatLng | null;
  restaurantCoords: LatLng;
  distanceKm: number;
  distanceSource: 'google_routes' | 'estimate_fallback' | 'pickup';
  etaMinutes: number;
  notes: string;
  items: {
    itemId: string;
    nameEn: string;
    nameAr: string;
    optionLabelEn: string;
    quantity: number;
    unitPrice: number;
    extrasSummary: string;
  }[];
  itemCount: number;
  subtotalJd: number;
  promoDiscountJd: number;
  autoPromoTitle: string;
  promoCode: string;
  deliveryFeeJd: number; // locked at checkout confirmation
  totalJd: number;
  summaryText: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  sandboxPaymentRef: string;
  idempotencyKey: string;
  status: OrderStage;
  rejectionReason: string;
  prepTimeMinutes: number;
  assignedDriverId: string;
  assignedDriverName: string;
  trackingConsentActive: boolean;
  stageTimestamps: Record<string, string>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DriverLocationDoc {
  orderId: string;
  driverId: string;
  driverName: string;
  lat: number;
  lng: number;
  active: boolean;
  updatedAt?: unknown;
}

export const EXTRA_CRISPY_PRICE_JD = 1.1;
export const EXTRA_SAUCE_PRICE_JD = 0.55;
export const BOOTSTRAPPED_ADMIN_EMAIL = 'mhdgh726@gmail.com';
