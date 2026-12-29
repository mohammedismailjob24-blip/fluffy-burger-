import { useState } from 'react';
import { ArrowRight, Check, Copy, Minus, ShoppingBag, Tag, Trash2, X } from 'lucide-react';
import type { CartItem, Language, Promotion, StoreSettings } from '../types/menu';
import { formatJd } from '../lib/firestoreService';
import { evaluateAutoPromotion } from '../lib/pricingEngine';

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  items: CartItem[];
  promotions: Promotion[];
  lang: Language;
  settings: StoreSettings;
  onUpdateQty: (cartKey: string, delta: number) => void;
  onRemoveItem: (cartKey: string) => void;
  onProceedToCheckout: () => void;
}

export function CartDrawer({
  open,
  onClose,
  items,
  promotions,
  lang,
  settings,
  onUpdateQty,
  onRemoveItem,
  onProceedToCheckout,
}: CartDrawerProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const subtotal =
    Math.round(items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0) * 100) / 100;
  const totalCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const autoPromo = evaluateAutoPromotion(items, promotions);
  const netSubtotal = Math.max(0, Math.round((subtotal - autoPromo.discountJd) * 100) / 100);

  const buildOrderSummary = () => {
    const lines = [
      `Fluffy Burger — Unofficial Demo Prototype`,
      '---',
      ...items.map((item) => {
        const extras: string[] = [];
        if (item.selectedSpice) extras.push(item.selectedSpice);
        if (item.extraCrispyCount > 0) extras.push(`+${item.extraCrispyCount} extra crispy`);
        if (item.extraSauces.length > 0) {
          extras.push(`+${item.extraSauces.map((s) => s.nameEn).join(', ')}`);
        }
        if (item.notes) extras.push(`Note: ${item.notes}`);
        const suffix = extras.length ? ` [${extras.join('; ')}]` : '';
        return `${item.quantity}x ${item.nameEn} (${item.optionLabelEn})${suffix} — ${formatJd(
          item.unitPrice * item.quantity
        )}`;
      }),
      '---',
      autoPromo.discountJd > 0
        ? `Auto Promo (${autoPromo.titleEn}): -${formatJd(autoPromo.discountJd)}`
        : null,
      `Estimated Subtotal (before delivery): ${formatJd(netSubtotal)}`,
    ].filter(Boolean);
    return lines.join('\n');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildOrderSummary());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label="Order Bag"
      onClick={onClose}
    >
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className="w-full max-w-md bg-white h-full flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#e8eceb]">
          <div>
            <h2 className="text-lg font-semibold text-[#161d21]">
              {lang === 'ar' ? 'سلة الطلب' : 'Your bag'}
            </h2>
            <p className="text-xs text-[#5d6b70] tabular-nums">
              {totalCount} {lang === 'ar' ? 'أصناف' : totalCount === 1 ? 'item' : 'items'} ·{' '}
              {lang === 'ar' ? 'نموذج تجريبي' : 'Demo prototype'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#4a575c] hover:bg-[#f2f5f4]"
            aria-label="Close bag"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {items.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <ShoppingBag className="w-10 h-10 mx-auto text-[#aeb9b5]" strokeWidth={1.5} />
              <p className="text-sm font-medium text-[#2c383d]">
                {lang === 'ar' ? 'السلة فارغة حالياً' : 'Your bag is empty'}
              </p>
              <p className="text-xs text-[#68757a] max-w-xs mx-auto leading-relaxed">
                {lang === 'ar'
                  ? 'اختر أي صنف من المنيو لإضافته وتجربة حساب التوصيل والدفع التجريبي.'
                  : 'Add items from the menu to test promo codes, map delivery fee calculation, and sandbox checkout.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#eef1f0]">
              {items.map((item) => (
                <li
                  key={item.cartKey}
                  className="py-4 first:pt-0 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#161d21] truncate">
                        {lang === 'ar' ? item.nameAr : item.nameEn}
                      </h3>
                      <span className="text-sm font-semibold text-[#161d21] tabular-nums whitespace-nowrap">
                        {formatJd(item.unitPrice * item.quantity)}
                      </span>
                    </div>
                    <p className="text-xs text-[#5d6b70]">
                      {lang === 'ar' ? item.optionLabelAr : item.optionLabelEn}
                      {item.selectedSpice ? ` · ${item.selectedSpice}` : ''}
                    </p>
                    {(item.extraCrispyCount > 0 || item.extraSauces.length > 0 || item.notes) && (
                      <p className="text-xs text-[#68757a] leading-relaxed">
                        {[
                          item.extraCrispyCount > 0
                            ? lang === 'ar'
                              ? `+${item.extraCrispyCount} قطعة كرسبي`
                              : `+${item.extraCrispyCount} extra crispy`
                            : null,
                          item.extraSauces.length > 0
                            ? item.extraSauces
                                .map((s) => (lang === 'ar' ? s.nameAr : s.nameEn))
                                .join(', ')
                            : null,
                          item.notes ? item.notes : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}

                    <div className="flex items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.cartKey, -1)}
                        className="w-8 h-8 rounded-md border border-[#dce2e0] flex items-center justify-center hover:bg-[#f2f5f4]"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center text-xs font-semibold tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.cartKey, 1)}
                        className="w-8 h-8 rounded-md border border-[#dce2e0] flex items-center justify-center hover:bg-[#f2f5f4]"
                        aria-label="Increase quantity"
                      >
                        <span className="text-sm leading-none">+</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.cartKey)}
                        className="ms-2 p-1.5 text-[#7a878b] hover:text-[#b43c2f]"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Footer */}
        {items.length > 0 && (
          <div className="border-t border-[#e8eceb] bg-[#fafbfa] px-6 py-4 space-y-3">
            <div className="space-y-1.5 text-sm">
              <div className="flex items-center justify-between text-[#4a575c]">
                <span>{lang === 'ar' ? 'المجموع الفرعي' : 'Subtotal'}</span>
                <span className="tabular-nums">{formatJd(subtotal)}</span>
              </div>

              {autoPromo.discountJd > 0 && (
                <div className="flex items-center justify-between text-[#2d6a5c] font-medium">
                  <span className="flex items-center gap-1.5 text-xs truncate">
                    <Tag className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {lang === 'ar' ? autoPromo.titleAr : autoPromo.titleEn}
                    </span>
                  </span>
                  <span className="tabular-nums whitespace-nowrap">
                    -{formatJd(autoPromo.discountJd)}
                  </span>
                </div>
              )}

              <div className="flex items-baseline justify-between pt-2 border-t border-[#e3e7e6]">
                <div>
                  <p className="text-sm font-semibold text-[#161d21]">
                    {lang === 'ar' ? 'الإجمالي قبل التوصيل' : 'Subtotal before delivery'}
                  </p>
                  <p className="text-[11px] text-[#68757a]">
                    {lang === 'ar' ? settings.taxNoticeAr : settings.taxNoticeEn}
                  </p>
                </div>
                <span className="text-xl font-bold text-[#161d21] tabular-nums">
                  {formatJd(netSubtotal)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onProceedToCheckout}
              className="w-full py-3 rounded-xl bg-[#2d6a5c] text-white text-sm font-semibold hover:bg-[#215046] transition-colors inline-flex items-center justify-center gap-2"
            >
              <span>{lang === 'ar' ? 'متابعة الدفع التجريبي' : 'Proceed to checkout'}</span>
              <ArrowRight className={`w-4 h-4 ${lang === 'ar' ? 'rotate-180' : ''}`} />
            </button>

            <button
              type="button"
              onClick={handleCopy}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#d6dedb] bg-white text-xs font-medium text-[#161d21] hover:bg-[#f2f5f4]"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[#2d6a5c]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied
                ? lang === 'ar'
                  ? 'تم نسخ الملخص'
                  : 'Summary copied'
                : lang === 'ar'
                ? 'نسخ ملخص الطلب'
                : 'Copy order summary'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
