import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { Language, MenuItem } from '../types/menu';
import { formatJd } from '../lib/firestoreService';

interface MenuCardProps {
  item: MenuItem;
  lang: Language;
  categoryLabel: string;
  onSelect: (item: MenuItem, initialOption?: 'sandwich' | 'meal') => void;
}

export function ProductImageFrame({
  item,
  aspectClass = 'aspect-[4/3]',
}: {
  item: Pick<MenuItem, 'imageUrl' | 'nameEn' | 'nameAr' | 'swatchHex' | 'portionLabelEn'>;
  aspectClass?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (item.imageUrl && !failed) {
    return (
      <div
        className={`relative w-full ${aspectClass} overflow-hidden`}
        style={{ backgroundColor: item.swatchHex || '#2d6a5c' }}
      >
        <img
          src={item.imageUrl}
          alt={`${item.nameEn} — ${item.nameAr}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative w-full ${aspectClass} flex flex-col items-center justify-center p-6 text-center select-none`}
      style={{ backgroundColor: item.swatchHex || '#2d6a5c' }}
    >
      <span className="text-white/95 font-display text-xl font-semibold tracking-tight leading-snug">
        {item.nameEn}
      </span>
      <span className="text-white/85 text-base font-medium mt-1" dir="rtl">
        {item.nameAr}
      </span>
      {item.portionLabelEn && (
        <span className="text-white/70 text-xs mt-3">{item.portionLabelEn}</span>
      )}
    </div>
  );
}

export function MenuCard({ item, lang, categoryLabel, onSelect }: MenuCardProps) {
  const primaryName = lang === 'ar' ? item.nameAr : item.nameEn;
  const secondaryName = lang === 'ar' ? item.nameEn : item.nameAr;
  const primaryDesc = lang === 'ar' ? item.descriptionAr : item.descriptionEn;

  return (
    <article
      className={`group flex flex-col bg-white border border-[#e3e7e6] rounded-xl overflow-hidden transition-transform duration-200 hover:-translate-y-0.5 hover:border-[#cbd3d0] ${
        !item.available ? 'opacity-65' : ''
      }`}
    >
      <button
        type="button"
        onClick={() => onSelect(item)}
        className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2d6a5c]"
        aria-label={`View details for ${item.nameEn}`}
      >
        <ProductImageFrame item={item} />
      </button>

      <div className="flex flex-col flex-1 p-5 gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5d6b70]">
              <span>{categoryLabel}</span>
              {item.spiceOptions.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#b84c1f] font-medium">
                    {item.spiceOptions.join(' / ')}
                  </span>
                </>
              )}
              {item.confirmationStatus === 'needs_confirmation' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#946200] font-medium">
                    {lang === 'ar' ? 'يحتاج تأكيد' : 'Needs confirmation'}
                  </span>
                </>
              )}
              {item.source === 'custom_addition' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#2d6a5c] font-medium">
                    {lang === 'ar' ? 'إضافة جديدة' : 'New addition'}
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => onSelect(item)}
              className="mt-1.5 text-start block group-hover:text-[#2d6a5c] transition-colors focus-visible:outline-none focus-visible:underline"
            >
              <h3 className="text-lg font-semibold text-[#161d21] leading-snug">{primaryName}</h3>
              <p className="text-sm text-[#5d6b70] mt-0.5" dir={lang === 'ar' ? 'ltr' : 'rtl'}>
                {secondaryName}
              </p>
            </button>
          </div>
        </div>

        {primaryDesc && (
          <p className="text-sm text-[#4a575c] leading-relaxed line-clamp-2">{primaryDesc}</p>
        )}

        <div className="mt-auto pt-4 border-t border-[#eef1f0]">
          {item.pricingMode === 'sandwich_meal' ? (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!item.available}
                  onClick={() => onSelect(item, 'sandwich')}
                  className="flex items-center justify-between px-3 py-2.5 rounded-lg border border-[#dce2e0] hover:border-[#2d6a5c] hover:bg-[#f2f7f5] transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2d6a5c]"
                >
                  <span className="text-xs font-medium text-[#445156] whitespace-nowrap">
                    {lang === 'ar' ? 'ساندويش' : 'Sandwich'}
                  </span>
                  <span className="text-sm font-semibold text-[#161d21] tabular-nums whitespace-nowrap">
                    {formatJd(item.sandwichPrice)}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={!item.available}
                  onClick={() => onSelect(item, 'meal')}
                  className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-[#2d6a5c] text-white hover:bg-[#215046] transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2d6a5c] focus-visible:ring-offset-1"
                >
                  <span className="text-xs font-medium text-white/90 whitespace-nowrap">
                    {lang === 'ar' ? 'وجبة' : 'Meal'}
                  </span>
                  <span className="text-sm font-semibold tabular-nums whitespace-nowrap">
                    {formatJd(item.mealPrice)}
                  </span>
                </button>
              </div>
              {item.mealIncludesEn && (
                <p className="text-xs text-[#68757a] truncate">
                  {lang === 'ar'
                    ? `الوجبة: ${item.mealIncludesAr}`
                    : `Meal: ${item.mealIncludesEn}`}
                </p>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <div>
                <span className="text-base font-semibold text-[#161d21] tabular-nums">
                  {formatJd(item.singlePrice)}
                </span>
                {(item.portionLabelEn || item.portionLabelAr) && (
                  <p className="text-xs text-[#68757a]">
                    {lang === 'ar' ? item.portionLabelAr : item.portionLabelEn}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={!item.available}
                onClick={() => onSelect(item)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2d6a5c] text-white text-sm font-medium hover:bg-[#215046] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2d6a5c] focus-visible:ring-offset-1"
              >
                <Plus className="w-4 h-4" />
                {item.available
                  ? lang === 'ar'
                    ? 'إضافة'
                    : 'Select'
                  : lang === 'ar'
                  ? 'غير متوفر'
                  : 'Unavailable'}
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
