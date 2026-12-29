import { useCallback, useEffect, useMemo, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { AlertTriangle, BookOpen, Image as ImageIcon, Search, ShoppingBag, Tag, X } from 'lucide-react';
import {
  type CartItem,
  type Category,
  type DeliveryConfig,
  type DeliveryZone,
  type Language,
  type MenuItem,
  type OrderRecord,
  type PromoCode,
  type Promotion,
  type RoleAssignment,
  type StoreSettings,
  type UserRole,
} from './types/menu';
import {
  DEFAULT_DELIVERY_CONFIG,
  DEFAULT_DELIVERY_ZONES,
  DEMO_PROMO_CODES,
  DEMO_PROMOTIONS,
  OFFICIAL_CATEGORIES,
  OFFICIAL_MENU_ITEMS,
  OFFICIAL_REFERENCE_POSTER,
  OFFICIAL_STORE_SETTINGS,
  SAUCE_ADDON_OPTIONS,
} from './data/officialMenu';
import { auth, googleProvider, isBootstrappedAdminEmail } from './lib/firebase';
import {
  fetchUserRole,
  loadGuestOrders,
  subscribeCategories,
  subscribeDeliveryConfig,
  subscribeDeliveryZones,
  subscribeMenuItems,
  subscribeOrders,
  subscribePromoCodes,
  subscribePromotions,
  subscribeRoleAssignments,
  subscribeStoreSettings,
} from './lib/firestoreService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MenuCard } from './components/MenuCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { OrderTrackingView } from './components/OrderTrackingView';
import { AboutPage, ContactPage, HandoverDocsPage } from './components/InfoPages';
import { AdminDashboard } from './components/AdminDashboard';

type AppView = 'menu' | 'track' | 'about' | 'contact' | 'handover' | 'portal';

const CART_STORAGE_KEY = 'fluffy-prototype-cart-v1';

function AppShell() {
  const [lang, setLang] = useState<Language>('en');
  const [view, setView] = useState<AppView>('menu');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [selectedInitialOpt, setSelectedInitialOpt] = useState<'sandwich' | 'meal' | undefined>(
    undefined
  );
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [trackedOrderNumber, setTrackedOrderNumber] = useState<string | undefined>(undefined);

  // Google Maps quota / auth tap
  const mapsApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);
  const mapsAvailable = Boolean(mapsApiKey) && !quotaExceeded;

  // Auth & RBAC state
  const [user, setUser] = useState<User | null>(null);
  const [userRole, setUserRole] = useState<UserRole>('customer');
  const isAuthorizedOwner = Boolean(
    user && user.emailVerified && (isBootstrappedAdminEmail(user.email) || userRole === 'owner')
  );

  useEffect(() => {
    return onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u && u.emailVerified) {
        if (isBootstrappedAdminEmail(u.email)) {
          setUserRole('owner');
        } else {
          const r = await fetchUserRole(u.uid);
          setUserRole(r);
        }
      } else {
        setUserRole('customer');
      }
    });
  }, []);

  // Firestore data state with officialMenu fallbacks before initial seed
  const [dbCategories, setDbCategories] = useState<Category[]>([]);
  const [dbItems, setDbItems] = useState<MenuItem[]>([]);
  const [dbSettings, setDbSettings] = useState<StoreSettings | null>(null);
  const [dbPromotions, setDbPromotions] = useState<Promotion[]>([]);
  const [dbPromoCodes, setDbPromoCodes] = useState<PromoCode[]>([]);
  const [dbDeliveryConfig, setDbDeliveryConfig] = useState<DeliveryConfig | null>(null);
  const [dbDeliveryZones, setDbDeliveryZones] = useState<DeliveryZone[]>([]);
  const [dbOrders, setDbOrders] = useState<OrderRecord[]>([]);
  const [roleAssignments, setRoleAssignments] = useState<RoleAssignment[]>([]);
  const [guestOrders, setGuestOrders] = useState<OrderRecord[]>(() => loadGuestOrders());

  const refreshGuestOrders = useCallback(() => {
    setGuestOrders(loadGuestOrders());
  }, []);

  useEffect(() => {
    const includeInactive = isAuthorizedOwner || userRole === 'staff';
    const unsubs = [
      subscribeCategories(includeInactive, setDbCategories, () => {}),
      subscribeMenuItems(includeInactive, setDbItems, () => {}),
      subscribeStoreSettings(setDbSettings, () => {}),
      subscribePromotions(includeInactive, setDbPromotions, () => {}),
      subscribePromoCodes(includeInactive, setDbPromoCodes, () => {}),
      subscribeDeliveryConfig(setDbDeliveryConfig, () => {}),
      subscribeDeliveryZones(includeInactive, setDbDeliveryZones, () => {}),
    ];
    return () => unsubs.forEach((u) => u());
  }, [isAuthorizedOwner, userRole]);

  useEffect(() => {
    if (!user) {
      setDbOrders([]);
      setRoleAssignments([]);
      return;
    }
    const unsubOrders = subscribeOrders(userRole, user.uid, setDbOrders, () => {});
    const unsubRoles = isAuthorizedOwner
      ? subscribeRoleAssignments(setRoleAssignments, () => {})
      : () => {};
    return () => {
      unsubOrders();
      unsubRoles();
    };
  }, [user, userRole, isAuthorizedOwner]);

  const dbSeeded = dbItems.length > 0;
  const categories = dbCategories.length > 0 ? dbCategories : OFFICIAL_CATEGORIES;
  const items = dbItems.length > 0 ? dbItems : OFFICIAL_MENU_ITEMS;
  const settings = dbSettings || OFFICIAL_STORE_SETTINGS;
  const promotions = dbPromotions.length > 0 ? dbPromotions : DEMO_PROMOTIONS;
  const promoCodes = dbPromoCodes.length > 0 ? dbPromoCodes : DEMO_PROMO_CODES;
  const deliveryConfig = dbDeliveryConfig || DEFAULT_DELIVERY_CONFIG;
  const deliveryZones = dbDeliveryZones.length > 0 ? dbDeliveryZones : DEFAULT_DELIVERY_ZONES;

  const combinedOrders = useMemo(() => {
    const map = new Map<string, OrderRecord>();
    for (const o of [...guestOrders, ...dbOrders]) {
      map.set(o.orderNumber, o);
    }
    return Array.from(map.values());
  }, [guestOrders, dbOrders]);

  // Persistent Cart State
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage errors
    }
  }, [cart]);

  const handleAddToCart = (newItem: CartItem) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.cartKey === newItem.cartKey);
      if (existing) {
        return prev.map((i) =>
          i.cartKey === newItem.cartKey ? { ...i, quantity: i.quantity + newItem.quantity } : i
        );
      }
      return [...prev, newItem];
    });
  };

  const handleUpdateQty = (cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => (i.cartKey === cartKey ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0)
    );
  };

  const handleRemoveItem = (cartKey: string) => {
    setCart((prev) => prev.filter((i) => i.cartKey !== cartKey));
  };

  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((it) => {
      if (activeCategory !== 'all' && it.categoryId !== activeCategory) return false;
      if (!q) return true;
      return (
        it.nameEn.toLowerCase().includes(q) ||
        it.nameAr.includes(q) ||
        it.descriptionEn.toLowerCase().includes(q) ||
        it.descriptionAr.includes(q)
      );
    });
  }, [items, activeCategory, searchQuery]);

  const featuredItems = useMemo(
    () => items.filter((it) => it.featured && it.available).slice(0, 4),
    [items]
  );

  const activePromotions = useMemo(
    () => promotions.filter((p) => p.active),
    [promotions]
  );

  const availableSauces = useMemo(() => {
    const fromMenu = items
      .filter((i) => i.categoryId === 'sauces' && i.pricingMode === 'single' && i.available)
      .map((i) => ({
        id: i.id,
        nameEn: i.nameEn,
        nameAr: i.nameAr,
        price: i.singlePrice ?? 0.55,
      }));
    return fromMenu.length > 0 ? fromMenu : SAUCE_ADDON_OPTIONS;
  }, [items]);

  const getCategoryLabel = (categoryId: string) => {
    const cat = categories.find((c) => c.id === categoryId);
    return cat ? (lang === 'ar' ? cat.nameAr : cat.nameEn) : categoryId;
  };

  const handleSignIn = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  return (
    <APIProvider
      apiKey={mapsApiKey}
      libraries={['marker', 'routes']}
      language={lang === 'ar' ? 'ar' : 'en'}
      region="JO"
    >
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className="min-h-screen flex flex-col bg-[#f9faf9] text-[#161d21]"
      >
        {/* Slim Permanent Unofficial Prototype Banner */}
        <div className="bg-[#243640] text-white/95 text-[11px] sm:text-xs py-1.5 px-4 text-center">
          {lang === 'ar'
            ? settings.promoBannerAr ||
              'نموذج تجريبي غير رسمي — بيانات ودفع تجريبي فقط. لا يتم تنفيذ أي طلبات حقيقية.'
            : settings.promoBannerEn ||
              'Unofficial Experimental Prototype — Demo data & sandbox payments only. No real orders processed.'}
        </div>

        {/* Tier 1 Google Maps Quota / Auth Fallback Banner */}
        {quotaExceeded && (
          <div className="sticky top-0 z-40 bg-amber-50 border-b border-amber-300 text-amber-900 px-4 py-2 text-xs flex flex-wrap items-center justify-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>
              Interactive Google Maps quota exceeded or unavailable — using distance estimate fallback.
            </span>
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline whitespace-nowrap"
            >
              Learn more
            </a>
          </div>
        )}

        {/* Clean 3-Zone Header */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#e3e7e6]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
            {/* Zone 1: Brand */}
            <button
              type="button"
              onClick={() => setView('menu')}
              className="flex items-center gap-2.5 text-start shrink-0 whitespace-nowrap"
            >
              <span className="w-8 h-8 rounded-lg bg-[#2d6a5c] text-white font-display font-bold text-sm flex items-center justify-center">
                FB
              </span>
              <span className="font-display text-lg font-bold text-[#161d21] tracking-tight">
                {lang === 'ar' ? settings.brandNameAr : settings.brandNameEn}
              </span>
            </button>

            {/* Zone 2: Navigation */}
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#4a575c]">
              {(
                [
                  { id: 'menu', en: 'Menu', ar: 'المنيو' },
                  { id: 'track', en: 'Track Order', ar: 'تتبع الطلب' },
                  { id: 'about', en: 'About', ar: 'عن النموذج' },
                  { id: 'portal', en: 'Admin Portal', ar: 'لوحة الإدارة' },
                ] as { id: AppView; en: string; ar: string }[]
              ).map((nav) => (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setView(nav.id)}
                  className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                    view === nav.id
                      ? 'border-[#2d6a5c] text-[#161d21]'
                      : 'border-transparent hover:text-[#161d21]'
                  }`}
                >
                  {lang === 'ar' ? nav.ar : nav.en}
                </button>
              ))}
            </nav>

            {/* Zone 3: Language + Bag */}
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setLang((l) => (l === 'en' ? 'ar' : 'en'))}
                className="px-3 py-1.5 rounded-lg border border-[#d6dedb] bg-white text-xs font-semibold text-[#161d21] hover:bg-[#f2f5f4] whitespace-nowrap shrink-0"
              >
                {lang === 'en' ? 'العربية' : 'English'}
              </button>
              <button
                type="button"
                onClick={() => setCartOpen(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#2d6a5c] text-white text-xs sm:text-sm font-semibold hover:bg-[#215046] transition-colors whitespace-nowrap shrink-0"
              >
                <ShoppingBag className="w-4 h-4" />
                <span className="tabular-nums">
                  {lang === 'ar' ? `السلة (${cartCount})` : `Bag (${cartCount})`}
                </span>
              </button>
            </div>
          </div>

          {/* Mobile Quick Nav Row */}
          <div className="md:hidden flex items-center gap-4 px-4 py-2 border-t border-[#eef1f0] overflow-x-auto text-xs font-medium text-[#4a575c]">
            {(
              [
                { id: 'menu', en: 'Menu', ar: 'المنيو' },
                { id: 'track', en: 'Track', ar: 'التتبع' },
                { id: 'about', en: 'About', ar: 'عن' },
                { id: 'contact', en: 'Contact', ar: 'التواصل' },
                { id: 'portal', en: 'Portal', ar: 'الإدارة' },
              ] as { id: AppView; en: string; ar: string }[]
            ).map((nav) => (
              <button
                key={nav.id}
                type="button"
                onClick={() => setView(nav.id)}
                className={`whitespace-nowrap shrink-0 ${
                  view === nav.id ? 'text-[#2d6a5c] font-semibold' : ''
                }`}
              >
                {lang === 'ar' ? nav.ar : nav.en}
              </button>
            ))}
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1">
          {view === 'menu' && (
            <>
              {/* Hero Section */}
              <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-8">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                  <div className="lg:col-span-7 space-y-5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#2d6a5c]">
                      {lang === 'ar'
                        ? 'تجربة رقمية غير رسمية — العملة: دينار أردني (JOD)'
                        : 'Unofficial Demo Prototype — Currency: JOD (Incl. tax)'}
                    </p>
                    <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#161d21] leading-[1.08] tracking-tight">
                      {lang === 'ar'
                        ? settings.heroTitleAr || OFFICIAL_STORE_SETTINGS.heroTitleAr
                        : settings.heroTitleEn || OFFICIAL_STORE_SETTINGS.heroTitleEn}
                    </h1>
                    <p className="text-base text-[#4a575c] max-w-2xl leading-relaxed">
                      {lang === 'ar'
                        ? settings.heroSubtitleAr || OFFICIAL_STORE_SETTINGS.heroSubtitleAr
                        : settings.heroSubtitleEn || OFFICIAL_STORE_SETTINGS.heroSubtitleEn}
                    </p>
                    <div className="flex flex-wrap gap-3 pt-1">
                      <a
                        href="#menu-catalog"
                        className="px-5 py-3 rounded-xl bg-[#2d6a5c] text-white text-sm font-semibold hover:bg-[#215046] transition-colors"
                      >
                        {lang === 'ar' ? 'تصفح المنيو الكامل' : 'Browse full menu'}
                      </a>
                      <button
                        type="button"
                        onClick={() => setView('track')}
                        className="px-5 py-3 rounded-xl border border-[#d6dedb] bg-white text-sm font-medium text-[#161d21] hover:bg-[#f2f5f4]"
                      >
                        {lang === 'ar' ? 'تتبع طلب تجريبي' : 'Track demo order'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPosterOpen(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl text-sm font-medium text-[#4a575c] hover:text-[#161d21]"
                      >
                        <ImageIcon className="w-4 h-4" />
                        {lang === 'ar' ? 'صورة المنيو المرجعية' : 'View reference poster'}
                      </button>
                    </div>
                  </div>

                  <div className="lg:col-span-5">
                    <div className="rounded-2xl overflow-hidden border border-[#e3e7e6] aspect-[4/3] bg-[#243640]">
                      <img
                        src="/assets/menu/hero-lineup.jpg"
                        alt="Fluffy Burger menu poster photography lineup"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                </div>

                {/* Active Demo Promotion Strip */}
                {activePromotions.length > 0 && (
                  <div className="mt-8 p-4 rounded-xl bg-[#f1f7f5] border border-[#cfe5dc] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 text-sm text-[#1f4d42]">
                      <Tag className="w-4 h-4 text-[#2d6a5c] shrink-0" />
                      <span className="font-medium">
                        {lang === 'ar' ? activePromotions[0].titleAr : activePromotions[0].titleEn}
                      </span>
                    </div>
                    <span className="text-xs text-[#2d6a5c] font-mono">
                      {lang === 'ar' ? 'أكواد تجريبية: DEMO10 · TRY1JD' : 'Try promo codes: DEMO10 · TRY1JD'}
                    </span>
                  </div>
                )}
              </section>

              {/* Featured Spotlight */}
              {featuredItems.length > 0 && activeCategory === 'all' && !searchQuery && (
                <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-10">
                  <div className="flex items-baseline justify-between mb-4">
                    <h2 className="font-display text-2xl font-bold text-[#161d21]">
                      {lang === 'ar' ? 'الأكثر طلباً' : 'Popular highlights'}
                    </h2>
                    <span className="text-xs text-[#68757a]">
                      {lang === 'ar' ? 'ساندويش أو وجبة' : 'Sandwich or Meal options'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                    {featuredItems.map((item) => (
                      <MenuCard
                        key={`feat-${item.id}`}
                        item={item}
                        lang={lang}
                        categoryLabel={getCategoryLabel(item.categoryId)}
                        onSelect={(it, opt) => {
                          setSelectedItem(it);
                          setSelectedInitialOpt(opt);
                        }}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Full Menu Catalog */}
              <section
                id="menu-catalog"
                className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 border-t border-[#e3e7e6]"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    <button
                      type="button"
                      onClick={() => setActiveCategory('all')}
                      className={`px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                        activeCategory === 'all'
                          ? 'bg-[#243640] text-white'
                          : 'bg-white border border-[#dce2e0] text-[#445156] hover:bg-[#f2f5f4]'
                      }`}
                    >
                      {lang === 'ar' ? 'الكل' : 'All'} ({items.length})
                    </button>
                    {categories
                      .filter((c) => c.active)
                      .map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setActiveCategory(cat.id)}
                          className={`px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                            activeCategory === cat.id
                              ? 'bg-[#243640] text-white'
                              : 'bg-white border border-[#dce2e0] text-[#445156] hover:bg-[#f2f5f4]'
                          }`}
                        >
                          {lang === 'ar' ? cat.nameAr : cat.nameEn}
                        </button>
                      ))}
                  </div>

                  <div className="relative w-full md:w-64 shrink-0">
                    <Search className="w-4 h-4 text-[#7a878b] absolute start-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={lang === 'ar' ? 'ابحث في المنيو...' : 'Search menu...'}
                      className="w-full ps-9 pe-3 py-2 text-sm rounded-lg border border-[#d6dedb] bg-white focus:outline-none focus:ring-2 focus:ring-[#2d6a5c]/30"
                    />
                  </div>
                </div>

                {visibleItems.length === 0 ? (
                  <div className="py-16 text-center text-sm text-[#5d6b70]">
                    {lang === 'ar'
                      ? 'لا توجد أصناف مطابقة للبحث.'
                      : 'No menu items match your search.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {visibleItems.map((item) => (
                      <MenuCard
                        key={item.id}
                        item={item}
                        lang={lang}
                        categoryLabel={getCategoryLabel(item.categoryId)}
                        onSelect={(it, opt) => {
                          setSelectedItem(it);
                          setSelectedInitialOpt(opt);
                        }}
                      />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {view === 'track' && (
            <OrderTrackingView
              orders={combinedOrders}
              initialOrderNumber={trackedOrderNumber}
              lang={lang}
              mapsAvailable={mapsAvailable}
              onOrdersChanged={refreshGuestOrders}
            />
          )}

          {view === 'about' && <AboutPage lang={lang} />}
          {view === 'contact' && <ContactPage lang={lang} settings={settings} />}
          {view === 'handover' && <HandoverDocsPage lang={lang} />}

          {view === 'portal' && (
            <AdminDashboard
              user={user}
              userRole={userRole}
              isAuthorizedOwner={isAuthorizedOwner}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              lang={lang}
              categories={categories}
              items={items}
              settings={settings}
              promotions={promotions}
              promoCodes={promoCodes}
              deliveryConfig={deliveryConfig}
              deliveryZones={deliveryZones}
              orders={combinedOrders}
              roleAssignments={roleAssignments}
              dbSeeded={dbSeeded}
              onOrdersChanged={refreshGuestOrders}
              onOpenPoster={() => setPosterOpen(true)}
            />
          )}
        </main>

        {/* Footer */}
        <footer className="border-t border-[#e3e7e6] bg-white mt-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-xs text-[#5d6b70]">
            <div className="space-y-1">
              <p className="font-semibold text-[#161d21]">
                {lang === 'ar' ? settings.brandNameAr : settings.brandNameEn} — Unofficial Experimental Prototype
              </p>
              <p>
                {lang === 'ar' ? settings.taxNoticeAr : settings.taxNoticeEn}
              </p>
              <p className="text-[#946200]">
                {lang === 'ar'
                  ? 'ليس الموقع الرسمي للمطعم. جميع الطلبات والمدفوعات والتحليلات تجريبية فقط.'
                  : 'Not the official restaurant website. All orders, payments, map pins, and analytics are for demonstration only.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 font-medium text-[#445156]">
              <button type="button" onClick={() => setView('about')} className="hover:text-[#2d6a5c]">
                {lang === 'ar' ? 'عن المشروع' : 'About'}
              </button>
              <button type="button" onClick={() => setView('contact')} className="hover:text-[#2d6a5c]">
                {lang === 'ar' ? 'التواصل التجريبي' : 'Contact'}
              </button>
              <button
                type="button"
                onClick={() => setView('handover')}
                className="inline-flex items-center gap-1 hover:text-[#2d6a5c]"
              >
                <BookOpen className="w-3.5 h-3.5" />
                {lang === 'ar' ? 'دليل التسليم' : 'Handover Docs'}
              </button>
              <button type="button" onClick={() => setPosterOpen(true)} className="hover:text-[#2d6a5c]">
                {lang === 'ar' ? 'صورة المنيو' : 'Reference Poster'}
              </button>
            </div>
          </div>
        </footer>

        {/* Modals & Drawers */}
        <ProductDetailModal
          item={selectedItem}
          initialOption={selectedInitialOpt}
          lang={lang}
          availableSauces={availableSauces}
          onClose={() => setSelectedItem(null)}
          onAddToCart={handleAddToCart}
        />

        <CartDrawer
          open={cartOpen}
          onClose={() => setCartOpen(false)}
          items={cart}
          promotions={promotions}
          lang={lang}
          settings={settings}
          onUpdateQty={handleUpdateQty}
          onRemoveItem={handleRemoveItem}
          onProceedToCheckout={() => {
            setCartOpen(false);
            setCheckoutOpen(true);
          }}
        />

        <CheckoutModal
          open={checkoutOpen}
          onClose={() => {
            setCheckoutOpen(false);
            if (trackedOrderNumber) setView('track');
          }}
          items={cart}
          promotions={promotions}
          promoCodes={promoCodes}
          deliveryConfig={deliveryConfig}
          deliveryZones={deliveryZones}
          lang={lang}
          user={user}
          mapsAvailable={mapsAvailable}
          onOrderConfirmed={(ord) => {
            setCart([]);
            setTrackedOrderNumber(ord.orderNumber);
            refreshGuestOrders();
          }}
        />

        {posterOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
            onClick={() => setPosterOpen(false)}
          >
            <div
              className="relative max-w-2xl max-h-[90vh] bg-white rounded-2xl overflow-hidden flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#e8eceb]">
                <span className="text-sm font-semibold text-[#161d21]">
                  {lang === 'ar' ? 'صورة المنيو المرجعية' : 'Attached Menu Reference Poster'}
                </span>
                <button
                  type="button"
                  onClick={() => setPosterOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-[#f2f5f4]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="overflow-y-auto p-3 bg-[#f7f9f8]">
                <img
                  src={OFFICIAL_REFERENCE_POSTER}
                  alt="Attached Fluffy Burger reference menu poster"
                  className="w-full h-auto rounded-lg"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </APIProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
