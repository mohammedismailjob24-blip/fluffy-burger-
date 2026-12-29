import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  BarChart3,
  Bell,
  Check,
  Database,
  LogOut,
  MapPin,
  Plus,
  Settings,
  Shield,
  Tag,
  Trash2,
  Truck,
  Upload,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  TRACKING_STAGES,
  type Category,
  type DeliveryConfig,
  type DeliveryPricingMode,
  type DeliveryZone,
  type Language,
  type MenuItem,
  type OrderRecord,
  type OrderStage,
  type PromoCode,
  type Promotion,
  type RoleAssignment,
  type StoreSettings,
  type UserRole,
} from '../types/menu';
import {
  DEMO_ANALYTICS_SNAPSHOT,
  DEMO_DRIVERS,
  MENU_PHOTO_LIBRARY,
} from '../data/officialMenu';
import {
  formatJd,
  removeCategory,
  removeDeliveryZone,
  removeMenuItem,
  removePromoCode,
  removePromotion,
  removeRoleAssignment,
  saveCategory,
  saveDeliveryConfig,
  saveDeliveryZone,
  saveMenuItem,
  savePromoCode,
  savePromotion,
  saveRoleAssignment,
  saveStoreSettings,
  seedOfficialMenuToFirestore,
  slugifyId,
  toggleMenuItemAvailability,
  transitionOrder,
  uploadProductImage,
} from '../lib/firestoreService';
import { formatPaymentStatus } from '../lib/paymentSandbox';
import { DriverPortal } from './DriverPortal';

type PortalTab =
  | 'orders'
  | 'menu'
  | 'promotions'
  | 'delivery'
  | 'content'
  | 'staff'
  | 'analytics'
  | 'driver';

interface AdminDashboardProps {
  user: User | null;
  userRole: UserRole;
  isAuthorizedOwner: boolean;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  lang: Language;
  categories: Category[];
  items: MenuItem[];
  settings: StoreSettings;
  promotions: Promotion[];
  promoCodes: PromoCode[];
  deliveryConfig: DeliveryConfig;
  deliveryZones: DeliveryZone[];
  orders: OrderRecord[];
  roleAssignments: RoleAssignment[];
  dbSeeded: boolean;
  onOrdersChanged: () => void;
  onOpenPoster: () => void;
}

function playNewOrderChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // ignore autoplay restriction
  }
}

export function AdminDashboard({
  user,
  userRole,
  isAuthorizedOwner,
  onSignIn,
  onSignOut,
  lang,
  categories,
  items,
  settings,
  promotions,
  promoCodes,
  deliveryConfig,
  deliveryZones,
  orders,
  roleAssignments,
  dbSeeded,
  onOrdersChanged,
  onOpenPoster,
}: AdminDashboardProps) {
  const [previewMode, setPreviewMode] = useState(false);
  const [viewAsRole, setViewAsRole] = useState<'owner' | 'staff' | 'driver'>(
    userRole === 'driver' ? 'driver' : userRole === 'staff' ? 'staff' : 'owner'
  );
  const [activeTab, setActiveTab] = useState<PortalTab>(
    userRole === 'driver' ? 'driver' : 'orders'
  );
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // New order chime watcher
  const prevReceivedCountRef = useRef<number>(
    orders.filter((o) => o.status === 'received').length
  );
  const receivedCount = useMemo(
    () => orders.filter((o) => o.status === 'received').length,
    [orders]
  );

  useEffect(() => {
    if (receivedCount > prevReceivedCountRef.current) {
      playNewOrderChime();
    }
    prevReceivedCountRef.current = receivedCount;
  }, [receivedCount]);

  // Effective role for UI gating
  const canEditDb = isAuthorizedOwner || userRole === 'owner' || userRole === 'staff';
  const effectiveRole: 'owner' | 'staff' | 'driver' =
    isAuthorizedOwner || userRole === 'owner'
      ? viewAsRole
      : userRole === 'staff'
      ? 'staff'
      : userRole === 'driver'
      ? 'driver'
      : previewMode
      ? viewAsRole
      : 'owner';

  const flash = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 3500);
  };

  // --- Orders Queue Local State ---
  const [rejectingOrder, setRejectingOrder] = useState<OrderRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [prepDraft, setPrepDraft] = useState<Record<string, number>>({});
  const [driverDraft, setDriverDraft] = useState<Record<string, string>>({});

  // --- Menu Item Editor State ---
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [isNewItem, setIsNewItem] = useState(false);
  const [ingEnText, setIngEnText] = useState('');
  const [ingArText, setIngArText] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);

  // --- Category Editor State ---
  const [catDraft, setCatDraft] = useState<Category>({
    id: '',
    nameEn: '',
    nameAr: '',
    descriptionEn: '',
    descriptionAr: '',
    sortOrder: categories.length + 1,
    active: true,
    source: 'custom_addition',
  });

  // --- Promotion / Code Drafts ---
  const [promoDraft, setPromoDraft] = useState<Promotion>({
    id: '',
    titleEn: '',
    titleAr: '',
    type: 'percentage',
    scope: 'entire_menu',
    targetId: '',
    value: 10,
    startsAt: '2026-01-01',
    endsAt: '2027-12-31',
    active: true,
  });
  const [codeDraft, setCodeDraft] = useState<PromoCode>({
    id: '',
    code: '',
    discountType: 'percentage',
    value: 10,
    minOrderJd: 5,
    maxDiscountJd: 3,
    maxUsage: 200,
    maxUsagePerCustomer: 3,
    usedCount: 0,
    expiresAt: '2027-12-31',
    active: true,
  });

  // --- Delivery Engine Drafts ---
  const [delivCfgDraft, setDelivCfgDraft] = useState<DeliveryConfig>(deliveryConfig);
  useEffect(() => {
    setDelivCfgDraft(deliveryConfig);
  }, [deliveryConfig]);
  const [zoneDraft, setZoneDraft] = useState<DeliveryZone>({
    id: '',
    nameEn: '',
    nameAr: '',
    fixedFeeJd: 1.5,
    active: true,
    centerLat: 31.96,
    centerLng: 35.88,
    radiusKm: 4,
  });

  // --- Content Settings Draft ---
  const [settingsDraft, setSettingsDraft] = useState<StoreSettings>(settings);
  useEffect(() => {
    setSettingsDraft(settings);
  }, [settings]);

  // --- Staff Role Draft ---
  const [roleDraft, setRoleDraft] = useState<RoleAssignment>({
    id: '',
    email: '',
    displayName: '',
    role: 'staff',
    active: true,
  });

  const driverOptions = useMemo(() => {
    const dbDrivers = roleAssignments
      .filter((r) => r.role === 'driver' && r.active)
      .map((r) => ({ id: r.id, name: r.displayName || r.email }));
    return [...DEMO_DRIVERS.map((d) => ({ id: d.id, name: d.name })), ...dbDrivers];
  }, [roleAssignments]);

  const requireOwnerWrite = () => {
    if (!user || !isAuthorizedOwner) {
      flash(
        'err',
        'Preview mode is read-only for database changes. Sign in as the authorized Owner to save to Firestore.'
      );
      return false;
    }
    return true;
  };

  // Sign-in Gate (unless user clicks Read-Only Demo Preview)
  if (!user && !previewMode) {
    return (
      <section className="max-w-lg mx-auto px-4 py-16 text-center space-y-5">
        <div className="w-12 h-12 rounded-xl bg-[#f1f7f5] text-[#2d6a5c] flex items-center justify-center mx-auto">
          <Shield className="w-6 h-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-[#161d21]">
          {lang === 'ar'
            ? 'بوابة الإدارة والموظفين والسائقين'
            : 'Management, Staff & Driver Portal'}
        </h1>
        <p className="text-sm text-[#5d6b70] leading-relaxed">
          {lang === 'ar'
            ? 'سجّل الدخول بحساب Google المعتمد للوصول للتحكم الكامل بقاعدة البيانات، أو افتح معاينة العرض لاستكشاف الواجهة.'
            : 'Sign in with an authorized Google account to manage live Firestore records, or open the safe read-only preview to explore all role dashboards.'}
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
          <button
            type="button"
            onClick={() => void onSignIn()}
            className="px-5 py-2.5 rounded-xl bg-[#2d6a5c] text-white text-sm font-semibold hover:bg-[#215046]"
          >
            {lang === 'ar' ? 'تسجيل الدخول بـ Google' : 'Sign in with Google'}
          </button>
          <button
            type="button"
            onClick={() => setPreviewMode(true)}
            className="px-5 py-2.5 rounded-xl border border-[#dce2e0] bg-white text-sm font-medium text-[#161d21] hover:bg-[#f2f5f4]"
          >
            {lang === 'ar' ? 'معاينة لوحة التحكم (Demo)' : 'Explore demo preview'}
          </button>
        </div>
      </section>
    );
  }

  const tabs: { id: PortalTab; label: string; icon: React.ReactNode; show: boolean; badge?: number }[] = [
    {
      id: 'orders',
      label: lang === 'ar' ? 'الطلبات' : 'Orders Queue',
      icon: <Bell className="w-4 h-4" />,
      show: effectiveRole === 'owner' || effectiveRole === 'staff',
      badge: receivedCount > 0 ? receivedCount : undefined,
    },
    {
      id: 'menu',
      label: lang === 'ar' ? 'المنيو' : 'Menu & Categories',
      icon: <UtensilsCrossed className="w-4 h-4" />,
      show: effectiveRole === 'owner' || effectiveRole === 'staff',
    },
    {
      id: 'promotions',
      label: lang === 'ar' ? 'العروض والأكواد' : 'Promos & Codes',
      icon: <Tag className="w-4 h-4" />,
      show: effectiveRole === 'owner',
    },
    {
      id: 'delivery',
      label: lang === 'ar' ? 'تسعير التوصيل' : 'Delivery Engine',
      icon: <MapPin className="w-4 h-4" />,
      show: effectiveRole === 'owner',
    },
    {
      id: 'content',
      label: lang === 'ar' ? 'محتوى الموقع' : 'Website Content',
      icon: <Settings className="w-4 h-4" />,
      show: effectiveRole === 'owner',
    },
    {
      id: 'staff',
      label: lang === 'ar' ? 'الموظفين والسائقين' : 'Staff & Roles',
      icon: <Users className="w-4 h-4" />,
      show: effectiveRole === 'owner',
    },
    {
      id: 'analytics',
      label: lang === 'ar' ? 'التحليلات (تجريبي)' : 'Analytics (Demo)',
      icon: <BarChart3 className="w-4 h-4" />,
      show: effectiveRole === 'owner',
    },
    {
      id: 'driver',
      label: lang === 'ar' ? 'بوابة السائق' : 'Driver View',
      icon: <Truck className="w-4 h-4" />,
      show: effectiveRole === 'driver' || effectiveRole === 'owner',
    },
  ];

  const handleSeed = async () => {
    if (!requireOwnerWrite()) return;
    setBusy(true);
    try {
      const res = await seedOfficialMenuToFirestore();
      flash('ok', `Seeded ${res.categoriesCount} categories, ${res.itemsCount} items & demo configs.`);
    } catch (e) {
      flash('err', e instanceof Error ? e.message : 'Seed failed.');
    } finally {
      setBusy(false);
    }
  };

  const openNewItemModal = () => {
    setIsNewItem(true);
    setIngEnText('');
    setIngArText('');
    setEditingItem({
      id: '',
      categoryId: categories[0]?.id || 'burgers',
      nameEn: '',
      nameAr: '',
      descriptionEn: '',
      descriptionAr: '',
      ingredientsEn: [],
      ingredientsAr: [],
      imageUrl: MENU_PHOTO_LIBRARY[0].url,
      swatchHex: '#2d6a5c',
      pricingMode: 'sandwich_meal',
      sandwichPrice: 3.5,
      mealPrice: 4.85,
      singlePrice: null,
      mealIncludesEn: 'Fries, drink of your choice, and sauce',
      mealIncludesAr: 'بطاطا - مشروب من اختيارك - صوص',
      portionLabelEn: '',
      portionLabelAr: '',
      spiceOptions: [],
      allowExtraCrispy: true,
      allowSauceAddon: true,
      featured: false,
      available: true,
      source: 'custom_addition',
      confirmationStatus: 'verified',
      confirmationNoteEn: '',
      confirmationNoteAr: '',
      sortOrder: items.length + 1,
    });
  };

  const openEditItemModal = (item: MenuItem) => {
    setIsNewItem(false);
    setIngEnText(item.ingredientsEn.join('\n'));
    setIngArText(item.ingredientsAr.join('\n'));
    setEditingItem({ ...item });
  };

  const handleSaveItem = async () => {
    if (!editingItem || !requireOwnerWrite()) return;
    setBusy(true);
    try {
      await saveMenuItem(
        {
          ...editingItem,
          ingredientsEn: ingEnText.split('\n').map((s) => s.trim()).filter(Boolean),
          ingredientsAr: ingArText.split('\n').map((s) => s.trim()).filter(Boolean),
        },
        isNewItem
      );
      setEditingItem(null);
      flash('ok', isNewItem ? 'Product added.' : 'Product updated.');
    } catch (e) {
      flash('err', e instanceof Error ? e.message : 'Save failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (file: File) => {
    if (!editingItem || !requireOwnerWrite()) return;
    setUploadingImg(true);
    try {
      const url = await uploadProductImage(file, editingItem.id || editingItem.nameEn || 'product');
      setEditingItem({ ...editingItem, imageUrl: url });
      flash('ok', 'Image uploaded to Firebase Storage.');
    } catch (e) {
      flash('err', e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setUploadingImg(false);
    }
  };

  return (
    <section
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6"
    >
      {/* Top Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[#e3e7e6]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2d6a5c]">
            {previewMode && !user
              ? 'Read-Only Demo Preview Mode'
              : `Role: ${effectiveRole.toUpperCase()} · ${user?.email || 'Guest'}`}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#161d21]">
            {lang === 'ar' ? 'لوحة إدارة المطعم التجريبية' : 'Operations & Management Portal'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(isAuthorizedOwner || userRole === 'owner' || previewMode) && (
            <div className="inline-flex rounded-lg border border-[#d6dedb] bg-white p-0.5 text-xs">
              {(['owner', 'staff', 'driver'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setViewAsRole(r);
                    if (r === 'driver') setActiveTab('driver');
                    else if (activeTab === 'driver') setActiveTab('orders');
                    else if (r === 'staff' && !['orders', 'menu'].includes(activeTab)) {
                      setActiveTab('orders');
                    }
                  }}
                  className={`px-3 py-1.5 rounded-md font-medium capitalize transition-colors ${
                    viewAsRole === r
                      ? 'bg-[#243640] text-white'
                      : 'text-[#445156] hover:bg-[#f2f5f4]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          )}

          {effectiveRole === 'owner' && !dbSeeded && isAuthorizedOwner && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSeed()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#c85a2b] text-white text-xs font-semibold hover:bg-[#a9481f]"
            >
              <Database className="w-3.5 h-3.5" />
              Seed Menu to DB
            </button>
          )}

          <button
            type="button"
            onClick={onOpenPoster}
            className="px-3 py-2 rounded-lg border border-[#d6dedb] bg-white text-xs font-medium text-[#161d21] hover:bg-[#f2f5f4]"
          >
            Poster Ref
          </button>

          {user ? (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#d6dedb] bg-white text-xs font-medium text-[#445156] hover:bg-[#f2f5f4]"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void onSignIn()}
              className="px-3.5 py-2 rounded-lg bg-[#2d6a5c] text-white text-xs font-semibold hover:bg-[#215046]"
            >
              Sign in (Owner)
            </button>
          )}
        </div>
      </div>

      {/* Notice */}
      {notice && (
        <div
          className={`p-3 rounded-lg text-xs font-medium border ${
            notice.type === 'ok'
              ? 'bg-[#e9f4f0] border-[#b7dccf] text-[#1f4d42]'
              : 'bg-[#fdf1ef] border-[#f2c8c2] text-[#9b2c20]'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Preview Read-only Warning */}
      {previewMode && !user && (
        <div className="p-3.5 rounded-lg bg-[#fcf6e8] border border-[#ebd7a7] text-xs text-[#6d4a00] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>
            Exploring in Demo Preview mode. Guest demo orders can be transitioned locally; sign in with the authorized Owner Google account to save menu, promo, delivery, or role changes to Firestore.
          </span>
        </div>
      )}

      {/* Tabs */}
      <nav className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[#e3e7e6]">
        {tabs
          .filter((t) => t.show)
          .map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#2d6a5c] text-[#2d6a5c]'
                    : 'border-transparent text-[#5d6b70] hover:text-[#161d21]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                {t.badge !== undefined && (
                  <span className="ms-1 px-1.5 py-0.5 text-[10px] font-bold bg-[#c85a2b] text-white rounded-full tabular-nums">
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
      </nav>

      {/* --- ORDERS QUEUE TAB --- */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-[#4a575c]">
              Manual acceptance required — orders are never auto-accepted. New arrivals trigger an audio alert.
            </p>
            <span className="text-xs font-medium text-[#5d6b70] tabular-nums">
              {orders.length} total orders
            </span>
          </div>

          {orders.length === 0 ? (
            <div className="bg-white border border-[#e3e7e6] rounded-xl p-10 text-center text-sm text-[#5d6b70]">
              No orders yet. Place a guest demo checkout order from the menu to see it arrive here live.
            </div>
          ) : (
            <div className="space-y-3">
              {orders.map((order) => {
                const stageIdx = TRACKING_STAGES.findIndex((s) => s.key === order.status);
                const nextStage =
                  stageIdx >= 0 && stageIdx < TRACKING_STAGES.length - 1
                    ? TRACKING_STAGES[stageIdx + 1]
                    : null;
                const prepMins = prepDraft[order.orderNumber] ?? order.prepTimeMinutes ?? 15;
                const selectedDrvId = driverDraft[order.orderNumber] ?? order.assignedDriverId ?? driverOptions[0]?.id ?? '';

                return (
                  <div
                    key={order.orderNumber}
                    className={`bg-white border rounded-xl p-5 space-y-4 ${
                      order.status === 'received' ? 'border-[#c85a2b]' : 'border-[#e3e7e6]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-base text-[#161d21] tabular-nums">
                            {order.orderNumber}
                          </span>
                          <span className="text-xs font-semibold uppercase tracking-wide text-[#2d6a5c]">
                            {order.status.replace(/_/g, ' ')}
                          </span>
                          {order.isGuestDemo && (
                            <span className="text-[11px] text-[#946200]">(Guest Demo)</span>
                          )}
                        </div>
                        <p className="text-xs text-[#4a575c] mt-1">
                          {order.customerName} · {order.customerPhone} · {order.fulfillment.toUpperCase()}
                        </p>
                        <p className="text-xs text-[#68757a] mt-0.5">
                          {order.branch} · {order.deliveryAddress}
                        </p>
                        <p className="text-xs text-[#2d6a5c] mt-1">
                          {formatPaymentStatus(order.paymentStatus, lang)} · {order.sandboxPaymentRef}
                        </p>
                      </div>

                      <div className="text-end">
                        <p className="text-lg font-bold text-[#161d21] tabular-nums">
                          {formatJd(order.totalJd)}
                        </p>
                        <p className="text-[11px] text-[#68757a] tabular-nums">
                          Delivery fee locked: {formatJd(order.deliveryFeeJd)}
                        </p>
                      </div>
                    </div>

                    <div className="text-xs text-[#4a575c] bg-[#fafbfa] rounded-lg p-3 border border-[#eef1f0]">
                      {order.items.map((it, idx) => (
                        <span key={idx} className="inline-block me-4">
                          {it.quantity}× {it.nameEn} ({it.optionLabelEn})
                        </span>
                      ))}
                    </div>

                    {order.rejectionReason && (
                      <p className="text-xs text-[#9b2c20] font-medium">
                        Rejection reason: {order.rejectionReason}
                      </p>
                    )}

                    {/* Action Bar */}
                    {order.status !== 'delivered' &&
                      order.status !== 'rejected' &&
                      order.status !== 'cancelled' && (
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#eef1f0]">
                          {order.status === 'received' ? (
                            <>
                              <label className="text-xs text-[#5d6b70] flex items-center gap-1.5">
                                Prep (min):
                                <input
                                  type="number"
                                  min={5}
                                  max={120}
                                  value={prepMins}
                                  onChange={(e) =>
                                    setPrepDraft((p) => ({
                                      ...p,
                                      [order.orderNumber]: Number(e.target.value) || 15,
                                    }))
                                  }
                                  className="w-16 px-2 py-1 rounded border border-[#d6dedb] text-xs"
                                />
                              </label>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!order.isGuestDemo && !canEditDb) {
                                    flash('err', 'Sign in as Staff or Owner to accept Firestore orders.');
                                    return;
                                  }
                                  await transitionOrder(order, 'confirmed', {
                                    prepTimeMinutes: prepMins,
                                  });
                                  onOrdersChanged();
                                  flash('ok', `Order ${order.orderNumber} accepted (${prepMins} min prep).`);
                                }}
                                className="px-3.5 py-2 rounded-lg bg-[#2d6a5c] text-white text-xs font-semibold hover:bg-[#215046]"
                              >
                                Accept order
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectingOrder(order);
                                  setRejectReason('');
                                }}
                                className="px-3.5 py-2 rounded-lg border border-[#f2c8c2] text-[#9b2c20] text-xs font-medium hover:bg-[#fdf1ef]"
                              >
                                Reject with reason
                              </button>
                            </>
                          ) : (
                            <>
                              {nextStage && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!order.isGuestDemo && !canEditDb) {
                                      flash('err', 'Sign in as Staff or Owner to update Firestore orders.');
                                      return;
                                    }
                                    const chosenDriver = driverOptions.find(
                                      (d) => d.id === selectedDrvId
                                    );
                                    await transitionOrder(order, nextStage.key as OrderStage, {
                                      ...(nextStage.key === 'driver_assigned' && chosenDriver
                                        ? {
                                            assignedDriverId: chosenDriver.id,
                                            assignedDriverName: chosenDriver.name,
                                          }
                                        : {}),
                                    });
                                    onOrdersChanged();
                                    flash('ok', `${order.orderNumber} → ${nextStage.labelEn}`);
                                  }}
                                  className="px-3.5 py-2 rounded-lg bg-[#243640] text-white text-xs font-medium hover:bg-[#1a2830]"
                                >
                                  Move to: {nextStage.labelEn}
                                </button>
                              )}

                              {order.fulfillment === 'delivery' && (
                                <div className="flex items-center gap-1.5">
                                  <select
                                    value={selectedDrvId}
                                    onChange={(e) =>
                                      setDriverDraft((p) => ({
                                        ...p,
                                        [order.orderNumber]: e.target.value,
                                      }))
                                    }
                                    className="px-2.5 py-1.5 rounded-lg border border-[#d6dedb] text-xs bg-white"
                                  >
                                    {driverOptions.map((d) => (
                                      <option key={d.id} value={d.id}>
                                        {d.name}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!order.isGuestDemo && !canEditDb) {
                                        flash('err', 'Sign in as Staff or Owner.');
                                        return;
                                      }
                                      const chosen = driverOptions.find(
                                        (d) => d.id === selectedDrvId
                                      );
                                      if (!chosen) return;
                                      await transitionOrder(order, 'driver_assigned', {
                                        assignedDriverId: chosen.id,
                                        assignedDriverName: chosen.name,
                                      });
                                      onOrdersChanged();
                                      flash('ok', `Assigned ${chosen.name}`);
                                    }}
                                    className="px-3 py-1.5 rounded-lg border border-[#d6dedb] text-xs font-medium hover:bg-[#f2f5f4]"
                                  >
                                    Assign driver
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Rejection Modal */}
          {rejectingOrder && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
              <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
                <h3 className="text-base font-semibold text-[#161d21]">
                  Reject {rejectingOrder.orderNumber}
                </h3>
                <textarea
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Enter mandatory reason (e.g., item out of stock, kitchen closing)..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#d6dedb] focus:outline-none focus:ring-2 focus:ring-[#2d6a5c]/30"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRejectingOrder(null)}
                    className="px-4 py-2 rounded-lg border border-[#d6dedb] text-xs font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!rejectReason.trim()}
                    onClick={async () => {
                      await transitionOrder(rejectingOrder, 'rejected', {
                        rejectionReason: rejectReason.trim(),
                      });
                      setRejectingOrder(null);
                      onOrdersChanged();
                      flash('ok', 'Order rejected.');
                    }}
                    className="px-4 py-2 rounded-lg bg-[#b43c2f] text-white text-xs font-semibold disabled:opacity-50"
                  >
                    Confirm reject
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* --- MENU & CATEGORIES TAB --- */}
      {activeTab === 'menu' && (
        <div className="space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-[#161d21]">
              Products ({items.length})
            </h2>
            {effectiveRole === 'owner' && (
              <button
                type="button"
                onClick={openNewItemModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2d6a5c] text-white text-xs font-semibold hover:bg-[#215046]"
              >
                <Plus className="w-4 h-4" />
                Add Product
              </button>
            )}
          </div>

          <div className="bg-white border border-[#e3e7e6] rounded-xl overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead className="bg-[#fafbfa] border-b border-[#e3e7e6] text-xs text-[#5d6b70]">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">Product</th>
                  <th className="px-4 py-3 text-start font-medium">Category</th>
                  <th className="px-4 py-3 text-start font-medium">Prices (JOD)</th>
                  <th className="px-4 py-3 text-start font-medium">Status</th>
                  <th className="px-4 py-3 text-end font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef1f0]">
                {items.map((it) => (
                  <tr key={it.id} className="hover:bg-[#fafbfa]">
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#161d21]">{it.nameEn}</p>
                      <p className="text-xs text-[#68757a]">{it.nameAr}</p>
                      {it.featured && (
                        <span className="text-[11px] font-medium text-[#2d6a5c]">Featured</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#4a575c]">{it.categoryId}</td>
                    <td className="px-4 py-3 text-xs tabular-nums">
                      {it.pricingMode === 'sandwich_meal'
                        ? `S: ${formatJd(it.sandwichPrice)} / M: ${formatJd(it.mealPrice)}`
                        : formatJd(it.singlePrice)}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!canEditDb) {
                            flash('err', 'Sign in as Staff or Owner to toggle availability.');
                            return;
                          }
                          await toggleMenuItemAvailability(it.id, !it.available);
                          flash('ok', `${it.nameEn} set to ${!it.available ? 'Available' : 'Paused'}.`);
                        }}
                        className={`text-xs font-medium px-2.5 py-1 rounded-md border ${
                          it.available
                            ? 'bg-[#e9f4f0] border-[#b7dccf] text-[#1f4d42]'
                            : 'bg-[#f4f6f6] border-[#d6dedb] text-[#68757a]'
                        }`}
                      >
                        {it.available ? 'Available' : 'Paused'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-end whitespace-nowrap space-x-2">
                      {effectiveRole === 'owner' && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditItemModal(it)}
                            className="text-xs font-medium text-[#2d6a5c] hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!requireOwnerWrite()) return;
                              await removeMenuItem(it.id);
                              flash('ok', `Deleted ${it.nameEn}`);
                            }}
                            className="text-xs font-medium text-[#b43c2f] hover:underline"
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {effectiveRole === 'owner' && (
            <div className="bg-white border border-[#e3e7e6] rounded-xl p-5 space-y-4">
              <h3 className="text-base font-semibold text-[#161d21]">Categories</h3>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input
                  placeholder="English name"
                  value={catDraft.nameEn}
                  onChange={(e) => setCatDraft({ ...catDraft, nameEn: e.target.value })}
                  className="px-3 py-2 text-sm rounded-lg border border-[#d6dedb]"
                />
                <input
                  placeholder="الاسم بالعربية"
                  value={catDraft.nameAr}
                  onChange={(e) => setCatDraft({ ...catDraft, nameAr: e.target.value })}
                  className="px-3 py-2 text-sm rounded-lg border border-[#d6dedb]"
                />
                <input
                  type="number"
                  placeholder="Order"
                  value={catDraft.sortOrder}
                  onChange={(e) =>
                    setCatDraft({ ...catDraft, sortOrder: Number(e.target.value) || 0 })
                  }
                  className="px-3 py-2 text-sm rounded-lg border border-[#d6dedb]"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!requireOwnerWrite() || !catDraft.nameEn.trim()) return;
                    await saveCategory(
                      { ...catDraft, id: slugifyId(catDraft.nameEn, 'cat') },
                      true
                    );
                    setCatDraft({
                      id: '',
                      nameEn: '',
                      nameAr: '',
                      descriptionEn: '',
                      descriptionAr: '',
                      sortOrder: categories.length + 2,
                      active: true,
                      source: 'custom_addition',
                    });
                    flash('ok', 'Category saved.');
                  }}
                  className="px-4 py-2 rounded-lg bg-[#243640] text-white text-xs font-semibold"
                >
                  Add Category
                </button>
              </div>
              <div className="divide-y divide-[#eef1f0] text-sm">
                {categories.map((c) => (
                  <div key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                    <span>
                      <strong>{c.nameEn}</strong> · {c.nameAr}{' '}
                      <span className="text-xs text-[#68757a]">(order {c.sortOrder})</span>
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!requireOwnerWrite()) return;
                        await removeCategory(c.id);
                        flash('ok', 'Category removed.');
                      }}
                      className="text-xs text-[#b43c2f] hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* --- PROMOTIONS & CODES TAB --- */}
      {activeTab === 'promotions' && effectiveRole === 'owner' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-[#e3e7e6] rounded-xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-[#161d21]">Automatic Promotions</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
              <input
                placeholder="Title (EN)"
                value={promoDraft.titleEn}
                onChange={(e) => setPromoDraft({ ...promoDraft, titleEn: e.target.value })}
                className="px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
              <input
                placeholder="العنوان (AR)"
                value={promoDraft.titleAr}
                onChange={(e) => setPromoDraft({ ...promoDraft, titleAr: e.target.value })}
                className="px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
              <select
                value={promoDraft.type}
                onChange={(e) =>
                  setPromoDraft({ ...promoDraft, type: e.target.value as Promotion['type'] })
                }
                className="px-3 py-2 rounded-lg border border-[#d6dedb] bg-white"
              >
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed JOD</option>
                <option value="bogo">Buy 1 Get 1</option>
              </select>
              <select
                value={promoDraft.scope}
                onChange={(e) =>
                  setPromoDraft({ ...promoDraft, scope: e.target.value as Promotion['scope'] })
                }
                className="px-3 py-2 rounded-lg border border-[#d6dedb] bg-white"
              >
                <option value="entire_menu">Entire Menu</option>
                <option value="category">Specific Category</option>
                <option value="product">Specific Product</option>
              </select>
              <input
                type="number"
                placeholder="Value (% or JOD)"
                value={promoDraft.value}
                onChange={(e) =>
                  setPromoDraft({ ...promoDraft, value: Number(e.target.value) || 0 })
                }
                className="px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
              <input
                placeholder="Target ID (if scoped)"
                value={promoDraft.targetId}
                onChange={(e) => setPromoDraft({ ...promoDraft, targetId: e.target.value })}
                className="px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!requireOwnerWrite() || !promoDraft.titleEn.trim()) return;
                await savePromotion(promoDraft, true);
                setPromoDraft({ ...promoDraft, id: '', titleEn: '', titleAr: '' });
                flash('ok', 'Promotion created.');
              }}
              className="px-4 py-2 rounded-lg bg-[#2d6a5c] text-white text-xs font-semibold"
            >
              Add Promotion
            </button>
            <ul className="divide-y divide-[#eef1f0] text-sm">
              {promotions.map((p) => (
                <li key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-[#161d21]">{p.titleEn}</p>
                    <p className="text-xs text-[#68757a]">
                      {p.type} · {p.scope} {p.targetId ? `(${p.targetId})` : ''} · {p.active ? 'Active' : 'Paused'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!requireOwnerWrite()) return;
                        await savePromotion({ ...p, active: !p.active }, false);
                      }}
                      className="text-[#2d6a5c] hover:underline"
                    >
                      {p.active ? 'Pause' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!requireOwnerWrite()) return;
                        await removePromotion(p.id);
                      }}
                      className="text-[#b43c2f]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-white border border-[#e3e7e6] rounded-xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-[#161d21]">Promo Codes</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
              <input
                placeholder="CODE (e.g. SAVE15)"
                value={codeDraft.code}
                onChange={(e) => setCodeDraft({ ...codeDraft, code: e.target.value.toUpperCase() })}
                className="px-3 py-2 rounded-lg border border-[#d6dedb] uppercase"
              />
              <select
                value={codeDraft.discountType}
                onChange={(e) =>
                  setCodeDraft({
                    ...codeDraft,
                    discountType: e.target.value as 'percentage' | 'fixed',
                  })
                }
                className="px-3 py-2 rounded-lg border border-[#d6dedb] bg-white"
              >
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed JOD</option>
              </select>
              <input
                type="number"
                placeholder="Value"
                value={codeDraft.value}
                onChange={(e) => setCodeDraft({ ...codeDraft, value: Number(e.target.value) || 0 })}
                className="px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
              <input
                type="number"
                placeholder="Min order (JOD)"
                value={codeDraft.minOrderJd}
                onChange={(e) =>
                  setCodeDraft({ ...codeDraft, minOrderJd: Number(e.target.value) || 0 })
                }
                className="px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
              <input
                type="number"
                placeholder="Max discount (JOD)"
                value={codeDraft.maxDiscountJd}
                onChange={(e) =>
                  setCodeDraft({ ...codeDraft, maxDiscountJd: Number(e.target.value) || 0 })
                }
                className="px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
              <input
                type="date"
                value={codeDraft.expiresAt}
                onChange={(e) => setCodeDraft({ ...codeDraft, expiresAt: e.target.value })}
                className="px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!requireOwnerWrite() || !codeDraft.code.trim()) return;
                await savePromoCode(codeDraft, true);
                setCodeDraft({ ...codeDraft, code: '' });
                flash('ok', 'Promo code saved.');
              }}
              className="px-4 py-2 rounded-lg bg-[#2d6a5c] text-white text-xs font-semibold"
            >
              Add Promo Code
            </button>
            <ul className="divide-y divide-[#eef1f0] text-sm">
              {promoCodes.map((c) => (
                <li key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#161d21] font-mono">{c.code}</p>
                    <p className="text-xs text-[#68757a] tabular-nums">
                      {c.discountType === 'percentage' ? `${c.value}%` : formatJd(c.value)} · Min{' '}
                      {formatJd(c.minOrderJd)} · Exp {c.expiresAt}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!requireOwnerWrite()) return;
                      await removePromoCode(c.id);
                    }}
                    className="text-[#b43c2f]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* --- DELIVERY ENGINE TAB --- */}
      {activeTab === 'delivery' && effectiveRole === 'owner' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-[#e3e7e6] rounded-xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-[#161d21]">Pricing Mode & Limits</h2>
            <div className="space-y-3 text-sm">
              <label className="block">
                <span className="text-xs text-[#5d6b70]">Calculation mode</span>
                <select
                  value={delivCfgDraft.mode}
                  onChange={(e) =>
                    setDelivCfgDraft({
                      ...delivCfgDraft,
                      mode: e.target.value as DeliveryPricingMode,
                    })
                  }
                  className="w-full mt-1 px-3 py-2 rounded-lg border border-[#d6dedb] bg-white"
                >
                  <option value="fixed_zone">Fixed Zone Fee</option>
                  <option value="base_plus_distance">Base Fee + Price/km</option>
                  <option value="combined">Combined (Zone + Distance)</option>
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label>
                  <span className="text-xs text-[#5d6b70]">Base fee (JOD)</span>
                  <input
                    type="number"
                    step="0.05"
                    value={delivCfgDraft.baseFeeJd}
                    onChange={(e) =>
                      setDelivCfgDraft({ ...delivCfgDraft, baseFeeJd: Number(e.target.value) || 0 })
                    }
                    className="w-full mt-1 px-3 py-2 rounded-lg border border-[#d6dedb]"
                  />
                </label>
                <label>
                  <span className="text-xs text-[#5d6b70]">Price per km (JOD)</span>
                  <input
                    type="number"
                    step="0.05"
                    value={delivCfgDraft.pricePerKmJd}
                    onChange={(e) =>
                      setDelivCfgDraft({
                        ...delivCfgDraft,
                        pricePerKmJd: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full mt-1 px-3 py-2 rounded-lg border border-[#d6dedb]"
                  />
                </label>
                <label>
                  <span className="text-xs text-[#5d6b70]">Min fee (JOD)</span>
                  <input
                    type="number"
                    step="0.05"
                    value={delivCfgDraft.minFeeJd}
                    onChange={(e) =>
                      setDelivCfgDraft({ ...delivCfgDraft, minFeeJd: Number(e.target.value) || 0 })
                    }
                    className="w-full mt-1 px-3 py-2 rounded-lg border border-[#d6dedb]"
                  />
                </label>
                <label>
                  <span className="text-xs text-[#5d6b70]">Max fee (JOD)</span>
                  <input
                    type="number"
                    step="0.05"
                    value={delivCfgDraft.maxFeeJd}
                    onChange={(e) =>
                      setDelivCfgDraft({ ...delivCfgDraft, maxFeeJd: Number(e.target.value) || 0 })
                    }
                    className="w-full mt-1 px-3 py-2 rounded-lg border border-[#d6dedb]"
                  />
                </label>
              </div>
              <label className="block">
                <span className="text-xs text-[#5d6b70]">Max delivery distance (km)</span>
                <input
                  type="number"
                  value={delivCfgDraft.maxDistanceKm}
                  onChange={(e) =>
                    setDelivCfgDraft({
                      ...delivCfgDraft,
                      maxDistanceKm: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full mt-1 px-3 py-2 rounded-lg border border-[#d6dedb]"
                />
              </label>

              <button
                type="button"
                onClick={async () => {
                  if (!requireOwnerWrite()) return;
                  await saveDeliveryConfig(delivCfgDraft);
                  flash('ok', 'Delivery pricing engine saved.');
                }}
                className="px-4 py-2.5 rounded-lg bg-[#2d6a5c] text-white text-xs font-semibold"
              >
                Save Delivery Config
              </button>
            </div>
          </div>

          <div className="bg-white border border-[#e3e7e6] rounded-xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-[#161d21]">Delivery Zones</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
              <input
                placeholder="Zone name (EN)"
                value={zoneDraft.nameEn}
                onChange={(e) => setZoneDraft({ ...zoneDraft, nameEn: e.target.value })}
                className="px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
              <input
                placeholder="اسم المنطقة (AR)"
                value={zoneDraft.nameAr}
                onChange={(e) => setZoneDraft({ ...zoneDraft, nameAr: e.target.value })}
                className="px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
              <input
                type="number"
                step="0.25"
                placeholder="Fixed fee JOD"
                value={zoneDraft.fixedFeeJd}
                onChange={(e) =>
                  setZoneDraft({ ...zoneDraft, fixedFeeJd: Number(e.target.value) || 0 })
                }
                className="px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
              <input
                type="number"
                step="0.5"
                placeholder="Radius (km)"
                value={zoneDraft.radiusKm}
                onChange={(e) =>
                  setZoneDraft({ ...zoneDraft, radiusKm: Number(e.target.value) || 3 })
                }
                className="px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!requireOwnerWrite() || !zoneDraft.nameEn.trim()) return;
                await saveDeliveryZone(zoneDraft, true);
                setZoneDraft({ ...zoneDraft, nameEn: '', nameAr: '' });
                flash('ok', 'Delivery zone added.');
              }}
              className="px-4 py-2 rounded-lg bg-[#243640] text-white text-xs font-semibold"
            >
              Add Zone
            </button>
            <ul className="divide-y divide-[#eef1f0] text-sm">
              {deliveryZones.map((z) => (
                <li key={z.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-[#161d21]">{z.nameEn}</p>
                    <p className="text-xs text-[#68757a] tabular-nums">
                      {formatJd(z.fixedFeeJd)} · {z.radiusKm} km radius
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!requireOwnerWrite()) return;
                      await removeDeliveryZone(z.id);
                    }}
                    className="text-[#b43c2f]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* --- CONTENT SETTINGS TAB --- */}
      {activeTab === 'content' && effectiveRole === 'owner' && (
        <div className="bg-white border border-[#e3e7e6] rounded-xl p-6 space-y-4 max-w-3xl text-sm">
          <h2 className="text-base font-semibold text-[#161d21]">Editable Website Content</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label>
              <span className="text-xs text-[#5d6b70]">Hero Title (EN)</span>
              <input
                value={settingsDraft.heroTitleEn || ''}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, heroTitleEn: e.target.value })}
                className="w-full mt-1 px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
            </label>
            <label>
              <span className="text-xs text-[#5d6b70]">Hero Title (AR)</span>
              <input
                value={settingsDraft.heroTitleAr || ''}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, heroTitleAr: e.target.value })}
                className="w-full mt-1 px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
            </label>
            <label className="sm:col-span-2">
              <span className="text-xs text-[#5d6b70]">Announcement Banner (EN)</span>
              <input
                value={settingsDraft.promoBannerEn || ''}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, promoBannerEn: e.target.value })}
                className="w-full mt-1 px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
            </label>
            <label>
              <span className="text-xs text-[#5d6b70]">Opening Hours (EN)</span>
              <input
                value={settingsDraft.openingHoursEn || ''}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, openingHoursEn: e.target.value })
                }
                className="w-full mt-1 px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
            </label>
            <label>
              <span className="text-xs text-[#5d6b70]">Social Placeholder</span>
              <input
                value={settingsDraft.instagramHandle || ''}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, instagramHandle: e.target.value })
                }
                className="w-full mt-1 px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={async () => {
              if (!requireOwnerWrite()) return;
              await saveStoreSettings(settingsDraft);
              flash('ok', 'Website content updated.');
            }}
            className="px-5 py-2.5 rounded-lg bg-[#2d6a5c] text-white text-xs font-semibold"
          >
            Save Website Content
          </button>
        </div>
      )}

      {/* --- STAFF & ROLES TAB --- */}
      {activeTab === 'staff' && effectiveRole === 'owner' && (
        <div className="bg-white border border-[#e3e7e6] rounded-xl p-6 space-y-5 max-w-3xl">
          <div>
            <h2 className="text-base font-semibold text-[#161d21]">RBAC Role Assignments</h2>
            <p className="text-xs text-[#5d6b70] mt-1">
              Assign Firebase Auth UIDs to `owner`, `staff`, or `driver` roles enforced directly by Firestore security rules.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
            <input
              placeholder="Firebase Auth UID"
              value={roleDraft.id}
              onChange={(e) => setRoleDraft({ ...roleDraft, id: e.target.value })}
              className="px-3 py-2 rounded-lg border border-[#d6dedb]"
            />
            <input
              placeholder="Email"
              value={roleDraft.email}
              onChange={(e) => setRoleDraft({ ...roleDraft, email: e.target.value })}
              className="px-3 py-2 rounded-lg border border-[#d6dedb]"
            />
            <input
              placeholder="Display name"
              value={roleDraft.displayName}
              onChange={(e) => setRoleDraft({ ...roleDraft, displayName: e.target.value })}
              className="px-3 py-2 rounded-lg border border-[#d6dedb]"
            />
            <select
              value={roleDraft.role}
              onChange={(e) =>
                setRoleDraft({
                  ...roleDraft,
                  role: e.target.value as RoleAssignment['role'],
                })
              }
              className="px-3 py-2 rounded-lg border border-[#d6dedb] bg-white"
            >
              <option value="staff">Staff</option>
              <option value="driver">Driver</option>
              <option value="owner">Owner</option>
            </select>
          </div>
          <button
            type="button"
            onClick={async () => {
              if (!requireOwnerWrite() || !roleDraft.id.trim() || !roleDraft.email.trim()) return;
              await saveRoleAssignment(roleDraft);
              setRoleDraft({ id: '', email: '', displayName: '', role: 'staff', active: true });
              flash('ok', 'Role saved.');
            }}
            className="px-4 py-2 rounded-lg bg-[#2d6a5c] text-white text-xs font-semibold"
          >
            Assign Role
          </button>

          <ul className="divide-y divide-[#eef1f0] text-sm">
            {roleAssignments.map((r) => (
              <li key={r.id} className="py-3 flex items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-[#161d21]">
                    {r.displayName} · <span className="uppercase text-xs text-[#2d6a5c]">{r.role}</span>
                  </p>
                  <p className="text-xs text-[#68757a] font-mono">{r.email} ({r.id})</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (!requireOwnerWrite()) return;
                    await removeRoleAssignment(r.id);
                    flash('ok', 'Role removed.');
                  }}
                  className="text-xs text-[#b43c2f] hover:underline"
                >
                  Revoke
                </button>
              </li>
            ))}
            {roleAssignments.length === 0 && (
              <li className="py-4 text-xs text-[#68757a]">
                No extra staff/driver assignments yet. Bootstrapped owner access is active for the configured owner email.
              </li>
            )}
          </ul>
        </div>
      )}

      {/* --- ANALYTICS TAB --- */}
      {activeTab === 'analytics' && effectiveRole === 'owner' && (
        <div className="space-y-6">
          <div className="p-3.5 rounded-lg bg-[#fcf6e8] border border-[#ebd7a7] text-xs text-[#6d4a00] font-medium">
            Demonstration Data — These metrics are illustrative prototype snapshots, NOT real Fluffy Burger sales or financial figures.
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Demo Sales Today', value: formatJd(DEMO_ANALYTICS_SNAPSHOT.dailySalesJd) },
              { label: 'Demo Orders Today', value: String(DEMO_ANALYTICS_SNAPSHOT.ordersToday) },
              { label: 'Avg Order Value', value: formatJd(DEMO_ANALYTICS_SNAPSHOT.averageOrderValueJd) },
              { label: 'Avg Delivery Time', value: `${DEMO_ANALYTICS_SNAPSHOT.avgDeliveryMinutes} min` },
            ].map((stat) => (
              <div key={stat.label} className="bg-white border border-[#e3e7e6] rounded-xl p-5">
                <p className="text-xs text-[#5d6b70]">{stat.label}</p>
                <p className="text-2xl font-bold text-[#161d21] tabular-nums mt-1">{stat.value}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-[#e3e7e6] rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#161d21]">Daily Sales (Demo JOD)</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={DEMO_ANALYTICS_SNAPSHOT.dailySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef1f0" />
                    <XAxis dataKey="day" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="sales" fill="#2d6a5c" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-[#e3e7e6] rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#161d21]">Payment Mix (Demo %)</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={DEMO_ANALYTICS_SNAPSHOT.paymentBreakdown}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={84}
                    >
                      {DEMO_ANALYTICS_SNAPSHOT.paymentBreakdown.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- DRIVER PORTAL TAB --- */}
      {activeTab === 'driver' && (
        <DriverPortal
          orders={orders}
          driverUid={user?.uid || 'driver-test-1'}
          driverName={user?.displayName || 'Test Driver A (Demo)'}
          lang={lang}
          isDemoPreview={effectiveRole === 'owner' || previewMode}
          onOrdersChanged={onOrdersChanged}
        />
      )}

      {/* --- EDIT PRODUCT MODAL --- */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#e8eceb]">
              <h3 className="text-base font-semibold text-[#161d21]">
                {isNewItem ? 'Add Product' : `Edit ${editingItem.nameEn}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="p-2 text-[#5d6b70] hover:bg-[#f2f5f4] rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  placeholder="English name"
                  value={editingItem.nameEn}
                  onChange={(e) => setEditingItem({ ...editingItem, nameEn: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-[#d6dedb]"
                />
                <input
                  placeholder="Arabic name"
                  value={editingItem.nameAr}
                  onChange={(e) => setEditingItem({ ...editingItem, nameAr: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-[#d6dedb]"
                />
                <select
                  value={editingItem.categoryId}
                  onChange={(e) => setEditingItem({ ...editingItem, categoryId: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-[#d6dedb] bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nameEn}
                    </option>
                  ))}
                </select>
                <select
                  value={editingItem.pricingMode}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      pricingMode: e.target.value as MenuItem['pricingMode'],
                    })
                  }
                  className="px-3 py-2 rounded-lg border border-[#d6dedb] bg-white"
                >
                  <option value="sandwich_meal">Sandwich & Meal</option>
                  <option value="single">Single Price</option>
                  <option value="combo_pack">Combo / Box</option>
                </select>
              </div>

              {editingItem.pricingMode === 'sandwich_meal' ? (
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="number"
                    step="0.05"
                    placeholder="Sandwich price"
                    value={editingItem.sandwichPrice ?? 0}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        sandwichPrice: Number(e.target.value) || 0,
                      })
                    }
                    className="px-3 py-2 rounded-lg border border-[#d6dedb]"
                  />
                  <input
                    type="number"
                    step="0.05"
                    placeholder="Meal price"
                    value={editingItem.mealPrice ?? 0}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, mealPrice: Number(e.target.value) || 0 })
                    }
                    className="px-3 py-2 rounded-lg border border-[#d6dedb]"
                  />
                </div>
              ) : (
                <input
                  type="number"
                  step="0.05"
                  placeholder="Price (JOD)"
                  value={editingItem.singlePrice ?? 0}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, singlePrice: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[#d6dedb]"
                />
              )}

              <textarea
                rows={2}
                placeholder="Description (EN)"
                value={editingItem.descriptionEn}
                onChange={(e) => setEditingItem({ ...editingItem, descriptionEn: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#d6dedb]"
              />
              <textarea
                rows={2}
                placeholder="Description (AR)"
                value={editingItem.descriptionAr}
                onChange={(e) => setEditingItem({ ...editingItem, descriptionAr: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#d6dedb]"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <textarea
                  rows={3}
                  placeholder="Ingredients EN (one per line)"
                  value={ingEnText}
                  onChange={(e) => setIngEnText(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-[#d6dedb]"
                />
                <textarea
                  rows={3}
                  placeholder="Ingredients AR (one per line)"
                  value={ingArText}
                  onChange={(e) => setIngArText(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-[#d6dedb]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  placeholder="Image URL"
                  value={editingItem.imageUrl}
                  onChange={(e) => setEditingItem({ ...editingItem, imageUrl: e.target.value })}
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-[#d6dedb]"
                />
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#d6dedb] text-xs font-medium cursor-pointer hover:bg-[#f2f5f4]">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingImg ? 'Uploading...' : 'Upload'}
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleFileUpload(file);
                    }}
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-5 pt-1 text-xs">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(editingItem.featured)}
                    onChange={(e) => setEditingItem({ ...editingItem, featured: e.target.checked })}
                  />
                  Featured on homepage
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editingItem.available}
                    onChange={(e) => setEditingItem({ ...editingItem, available: e.target.checked })}
                  />
                  Available
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editingItem.confirmationStatus === 'needs_confirmation'}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        confirmationStatus: e.target.checked ? 'needs_confirmation' : 'verified',
                      })
                    }
                  />
                  Needs Restaurant Confirmation
                </label>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#e8eceb] bg-[#fafbfa] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 rounded-lg border border-[#d6dedb] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveItem()}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#2d6a5c] text-white text-xs font-semibold"
              >
                <Check className="w-3.5 h-3.5" />
                Save Product
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
