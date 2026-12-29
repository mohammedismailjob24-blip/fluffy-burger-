import { useEffect, useState } from 'react';
import { Check, Minus, Plus, X, AlertCircle } from 'lucide-react';
import {
  EXTRA_CRISPY_PRICE_JD,
  type CartItem,
  type Language,
  type MenuItem,
  type SpiceLevel,
} from '../types/menu';
import { SAUCE_ADDON_OPTIONS } from '../data/officialMenu';
import { formatJd } from '../lib/firestoreService';
import { ProductImageFrame } from './MenuCard';

interface ProductDetailModalProps {
  item: MenuItem | null;
  initialOption?: 'sandwich' | 'meal';
  lang: Language;
  availableSauces?: { id: string; nameEn: string; nameAr: string; price: number }[];
  extraCrispyPrice?: number;
  onClose: () => void;
  onAddToCart: (cartItem: CartItem) => void;
}

export function ProductDetailModal({
  item,
  initialOption,
  lang,
  availableSauces,
  extraCrispyPrice = EXTRA_CRISPY_PRICE_JD,
  onClose,
  onAddToCart,
}: ProductDetailModalProps) {
  const [option, setOption] = useState<'sandwich' | 'meal' | 'single' | 'combo'>('single');
  const [selectedSpice, setSelectedSpice] = useState<SpiceLevel | undefined>(undefined);
  const [extraCrispyCount, setExtraCrispyCount] = useState(0);
  const [selectedSauces, setSelectedSauces] = useState<string[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!item) return;
    if (item.pricingMode === 'sandwich_meal') {
      setOption(initialOption || 'sandwich');
    } else if (item.pricingMode === 'combo_pack') {
      setOption('combo');
    } else {
      setOption('single');
    }
    setSelectedSpice(item.spiceOptions[0]);
    setExtraCrispyCount(0);
    setSelectedSauces([]);
    setQuantity(1);
    setNotes('');
  }, [item, initialOption]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  if (!item) return null;

  const saucesList =
    availableSauces && availableSauces.length > 0 ? availableSauces : SAUCE_ADDON_OPTIONS;

  const basePrice =
    item.pricingMode === 'sandwich_meal'
      ? option === 'meal'
        ? item.mealPrice ?? 0
        : item.sandwichPrice ?? 0
      : item.singlePrice ?? 0;

  const chosenSauceObjs = saucesList.filter((s) => selectedSauces.includes(s.id));
  const saucesTotal = chosenSauceObjs.reduce((sum, s) => sum + s.price, 0);
  const crispyTotal = extraCrispyCount * extraCrispyPrice;
  const unitPrice = Math.round((basePrice + saucesTotal + crispyTotal) * 100) / 100;
  const totalPrice = Math.round(unitPrice * quantity * 100) / 100;

  const toggleSauce = (sauceId: string) => {
    setSelectedSauces((prev) =>
      prev.includes(sauceId) ? prev.filter((id) => id !== sauceId) : [...prev, sauceId]
    );
  };

  const handleAdd = () => {
    const optionLabelEn =
      item.pricingMode === 'sandwich_meal'
        ? option === 'meal'
          ? 'Meal'
          : 'Sandwich'
        : item.portionLabelEn || 'Standard';
    const optionLabelAr =
      item.pricingMode === 'sandwich_meal'
        ? option === 'meal'
          ? 'وجبة'
          : 'ساندويش'
        : item.portionLabelAr || 'عادي';

    const cartKey = [
      item.id,
      option,
      selectedSpice || 'none',
      extraCrispyCount,
      [...selectedSauces].sort().join(','),
      notes.trim(),
    ].join('|');

    onAddToCart({
      cartKey,
      itemId: item.id,
      categoryId: item.categoryId,
      nameEn: item.nameEn,
      nameAr: item.nameAr,
      imageUrl: item.imageUrl,
      swatchHex: item.swatchHex,
      optionType: option,
      optionLabelEn,
      optionLabelAr,
      unitPrice,
      quantity,
      selectedSpice,
      extraCrispyCount,
      extraSauces: chosenSauceObjs,
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  const spiceLabel = (s: SpiceLevel) => {
    if (lang === 'ar') {
      if (s === 'Mild') return 'عادي (Mild)';
      if (s === 'Spicy') return 'سبايسي (Spicy)';
      return 'حار (Hot)';
    }
    return s;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
      onClick={onClose}
    >
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className="w-full sm:max-w-3xl max-h-[92vh] bg-white sm:rounded-2xl rounded-t-2xl overflow-hidden flex flex-col shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#e8eceb]">
          <div className="min-w-0">
            <p className="text-xs text-[#5d6b70]">
              {item.source === 'official_menu'
                ? lang === 'ar'
                  ? 'منيو فلافي برجر الرسمي'
                  : 'Official Fluffy Burger Menu'
                : lang === 'ar'
                ? 'إضافة جديدة من المطعم'
                : 'Restaurant Addition'}
            </p>
            <h2 id="pdp-title" className="text-lg font-semibold text-[#161d21] truncate">
              {lang === 'ar' ? item.nameAr : item.nameEn}
              <span className="text-[#68757a] font-normal mx-2">/</span>
              <span className="text-base font-normal text-[#4a575c]">
                {lang === 'ar' ? item.nameEn : item.nameAr}
              </span>
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#4a575c] hover:bg-[#f2f5f4] hover:text-[#161d21] transition-colors shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 p-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            <div className="md:col-span-5 rounded-xl overflow-hidden border border-[#e8eceb]">
              <ProductImageFrame item={item} aspectClass="aspect-[4/3]" />
            </div>

            <div className="md:col-span-7 flex flex-col gap-5">
              {/* Bilingual Description */}
              {(item.descriptionEn || item.descriptionAr) && (
                <div className="space-y-1.5">
                  <p className="text-sm text-[#161d21] leading-relaxed">
                    {lang === 'ar' ? item.descriptionAr : item.descriptionEn}
                  </p>
                  <p
                    className="text-sm text-[#5d6b70] leading-relaxed"
                    dir={lang === 'ar' ? 'ltr' : 'rtl'}
                  >
                    {lang === 'ar' ? item.descriptionEn : item.descriptionAr}
                  </p>
                </div>
              )}

              {/* Confirmation Warning if flagged */}
              {item.confirmationStatus === 'needs_confirmation' && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#fcf6e8] border border-[#ebd7a7] text-[#6d4a00] text-xs leading-relaxed">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {lang === 'ar'
                      ? item.confirmationNoteAr || 'يحتاج تأكيد المطعم.'
                      : item.confirmationNoteEn || 'Needs Restaurant Confirmation.'}
                  </span>
                </div>
              )}

              {/* Ingredients */}
              {(item.ingredientsEn.length > 0 || item.ingredientsAr.length > 0) && (
                <div className="pt-3 border-t border-[#eef1f0]">
                  <h3 className="text-xs font-semibold text-[#445156] mb-2">
                    {lang === 'ar' ? 'المكونات / المحتويات' : 'Ingredients / Includes'}
                  </h3>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-sm text-[#2c383d]">
                    {(lang === 'ar' ? item.ingredientsAr : item.ingredientsEn).map((ing, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-[#2d6a5c] mt-0.5">•</span>
                        <span>{ing}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Sandwich vs Meal selector */}
              {item.pricingMode === 'sandwich_meal' && (
                <div className="pt-3 border-t border-[#eef1f0]">
                  <h3 className="text-xs font-semibold text-[#445156] mb-2.5">
                    {lang === 'ar' ? 'اختر النوع' : 'Choose option'}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setOption('sandwich')}
                      className={`p-3.5 rounded-xl border text-start transition-colors ${
                        option === 'sandwich'
                          ? 'border-[#2d6a5c] bg-[#f1f7f5]'
                          : 'border-[#dce2e0] hover:border-[#b5c2be]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#161d21]">
                          {lang === 'ar' ? 'ساندويش' : 'Sandwich'}
                        </span>
                        <span className="text-sm font-semibold text-[#161d21] tabular-nums">
                          {formatJd(item.sandwichPrice)}
                        </span>
                      </div>
                      <p className="text-xs text-[#5d6b70] mt-1">
                        {lang === 'ar' ? 'ساندويش فقط' : 'Sandwich only'}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setOption('meal')}
                      className={`p-3.5 rounded-xl border text-start transition-colors ${
                        option === 'meal'
                          ? 'border-[#2d6a5c] bg-[#f1f7f5]'
                          : 'border-[#dce2e0] hover:border-[#b5c2be]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#161d21]">
                          {lang === 'ar' ? 'وجبة' : 'Meal'}
                        </span>
                        <span className="text-sm font-semibold text-[#2d6a5c] tabular-nums">
                          {formatJd(item.mealPrice)}
                        </span>
                      </div>
                      <p className="text-xs text-[#5d6b70] mt-1">
                        {lang === 'ar'
                          ? item.mealIncludesAr || 'بطاطا - مشروب - صوص'
                          : item.mealIncludesEn || 'Fries, drink, sauce'}
                      </p>
                    </button>
                  </div>
                </div>
              )}

              {/* Spice selector */}
              {item.spiceOptions.length > 0 && (
                <div className="pt-3 border-t border-[#eef1f0]">
                  <h3 className="text-xs font-semibold text-[#445156] mb-2">
                    {item.spiceOptions.length === 1
                      ? lang === 'ar'
                        ? 'مستوى الحرارة'
                        : 'Spice level'
                      : lang === 'ar'
                      ? 'اختر مستوى الحرارة'
                      : 'Choose spice level'}
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {item.spiceOptions.map((sp) => {
                      const active = selectedSpice === sp;
                      return (
                        <button
                          key={sp}
                          type="button"
                          onClick={() => setSelectedSpice(sp)}
                          className={`px-3.5 py-2 rounded-lg text-sm font-medium border transition-colors whitespace-nowrap ${
                            active
                              ? 'border-[#c85a2b] bg-[#fdf2ed] text-[#9b3d17]'
                              : 'border-[#dce2e0] text-[#445156] hover:border-[#b5c2be]'
                          }`}
                        >
                          {spiceLabel(sp)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Extra Crispy Piece Add-on (exact 1.10 JD menu footnote) */}
              {item.allowExtraCrispy && (
                <div className="pt-3 border-t border-[#eef1f0] flex items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-medium text-[#161d21]">
                      {lang === 'ar' ? 'إضافة قطعة كرسبي' : 'Add extra crispy piece'}
                    </h3>
                    <p className="text-xs text-[#5d6b70] tabular-nums">
                      +{formatJd(extraCrispyPrice)} {lang === 'ar' ? 'لكل قطعة' : 'each'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setExtraCrispyCount((c) => Math.max(0, c - 1))}
                      className="w-9 h-9 rounded-lg border border-[#dce2e0] flex items-center justify-center hover:bg-[#f2f5f4]"
                      aria-label="Remove extra crispy piece"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-6 text-center text-sm font-semibold tabular-nums">
                      {extraCrispyCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => setExtraCrispyCount((c) => Math.min(10, c + 1))}
                      className="w-9 h-9 rounded-lg border border-[#dce2e0] flex items-center justify-center hover:bg-[#f2f5f4]"
                      aria-label="Add extra crispy piece"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Extra Sauces Add-on (exact official sauces menu) */}
              {item.allowSauceAddon && saucesList.length > 0 && (
                <div className="pt-3 border-t border-[#eef1f0]">
                  <h3 className="text-xs font-semibold text-[#445156] mb-2">
                    {lang === 'ar' ? 'إضافة صوصات إضافية' : 'Add extra sauces'}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {saucesList.map((sauce) => {
                      const checked = selectedSauces.includes(sauce.id);
                      return (
                        <button
                          key={sauce.id}
                          type="button"
                          onClick={() => toggleSauce(sauce.id)}
                          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-sm transition-colors ${
                            checked
                              ? 'border-[#2d6a5c] bg-[#f1f7f5] text-[#161d21]'
                              : 'border-[#e3e7e6] text-[#445156] hover:bg-[#f7f9f8]'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                checked
                                  ? 'bg-[#2d6a5c] border-[#2d6a5c] text-white'
                                  : 'border-[#bcc7c3]'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                            <span className="truncate">
                              {lang === 'ar' ? sauce.nameAr : sauce.nameEn}
                            </span>
                          </span>
                          <span className="text-xs font-medium text-[#5d6b70] tabular-nums whitespace-nowrap">
                            +{formatJd(sauce.price)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Special instructions */}
              <div className="pt-3 border-t border-[#eef1f0]">
                <label
                  htmlFor="item-notes"
                  className="block text-xs font-semibold text-[#445156] mb-1.5"
                >
                  {lang === 'ar'
                    ? 'ملاحظات (مثال: اختيار المشروب أو الصوص للوجبة)'
                    : 'Special notes (e.g. drink/sauce choice for meal or box)'}
                </label>
                <input
                  id="item-notes"
                  type="text"
                  maxLength={200}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    lang === 'ar'
                      ? 'اكتب اختياراتك أو بدون مخلل...'
                      : 'Write your preferred choices or modifications...'
                  }
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#d6dedb] focus:outline-none focus:ring-2 focus:ring-[#2d6a5c]/30 focus:border-[#2d6a5c]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Sticky footer */}
        <div className="px-6 py-4 border-t border-[#e8eceb] bg-[#fafbfa] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className="w-10 h-10 rounded-lg border border-[#d6dedb] bg-white flex items-center justify-center hover:bg-[#f2f5f4]"
              aria-label="Decrease quantity"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="w-8 text-center text-base font-semibold tabular-nums">{quantity}</span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(30, q + 1))}
              className="w-10 h-10 rounded-lg border border-[#d6dedb] bg-white flex items-center justify-center hover:bg-[#f2f5f4]"
              aria-label="Increase quantity"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            disabled={!item.available}
            onClick={handleAdd}
            className="flex-1 sm:flex-none sm:min-w-[240px] px-6 py-3 rounded-xl bg-[#2d6a5c] text-white text-sm font-semibold hover:bg-[#215046] transition-colors flex items-center justify-between gap-4 disabled:opacity-50"
          >
            <span>{lang === 'ar' ? 'أضف إلى السلة' : 'Add to bag'}</span>
            <span className="tabular-nums">{formatJd(totalPrice)}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
