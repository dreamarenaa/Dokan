import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Download, Check, Copy, AlertTriangle } from 'lucide-react';

interface IconMeta {
  index: number;
  name: string;
  file: string;
  category: 'Candy & Sweets' | 'Cookies & Cakes' | 'Drinks' | 'Festive Items';
  awaitingReference?: boolean;
}

const CHRISTMAS_ICONS: IconMeta[] = [
  { index: 1, name: 'Lollipop', file: '01-lollipop.svg', category: 'Candy & Sweets' },
  { index: 2, name: 'Candy Cane', file: '02-candy-cane.svg', category: 'Candy & Sweets' },
  { index: 3, name: 'Wrapped Candy', file: '03-wrapped-candy.svg', category: 'Candy & Sweets' },
  { index: 4, name: 'Chocolate Bar', file: '04-chocolate-bar.svg', category: 'Candy & Sweets' },
  { index: 5, name: 'Chocolate Chip Cookie', file: '05-chocolate-chip-cookie.svg', category: 'Cookies & Cakes' },
  { index: 6, name: 'Gingerbread Man', file: '06-gingerbread-man.svg', category: 'Cookies & Cakes' },
  { index: 7, name: 'Cupcake', file: '07-cupcake.svg', category: 'Cookies & Cakes' },
  { index: 8, name: 'Donut', file: '08-donut.svg', category: 'Cookies & Cakes' },
  { index: 9, name: 'Macaron', file: '09-macaron.svg', category: 'Cookies & Cakes' },
  { index: 10, name: 'Strawberry Cake', file: '10-strawberry-cake.svg', category: 'Cookies & Cakes' },
  { index: 11, name: 'Hot Chocolate', file: '11-hot-chocolate.svg', category: 'Drinks' },
  { index: 12, name: 'Milkshake', file: '12-milkshake.svg', category: 'Drinks' },
  { index: 13, name: 'Star Cookie', file: '13-star-cookie.svg', category: 'Cookies & Cakes' },
  { index: 14, name: 'Heart Cookie', file: '14-heart-cookie.svg', category: 'Cookies & Cakes' },
  { index: 15, name: 'Christmas Tree Cookie', file: '15-christmas-tree-cookie.svg', category: 'Cookies & Cakes' },
  { index: 16, name: 'Snowflake Cookie', file: '16-snowflake-cookie.svg', category: 'Cookies & Cakes' },
  { index: 17, name: 'Jam Cookie', file: '17-jam-cookie.svg', category: 'Cookies & Cakes' },
  { index: 18, name: 'Christmas Yule Log', file: '18-christmas-yule-log.svg', category: 'Cookies & Cakes' },
  { index: 19, name: 'Gift Box', file: '19-gift-box.svg', category: 'Festive Items' },
  { index: 20, name: 'Christmas Stocking', file: '20-christmas-stocking.svg', category: 'Festive Items', awaitingReference: true },
  { index: 21, name: 'Santa Hat', file: '21-santa-hat.svg', category: 'Festive Items' },
  { index: 22, name: 'Christmas Holly', file: '22-christmas-holly.svg', category: 'Festive Items' },
  { index: 23, name: 'Christmas Bell', file: '23-christmas-bell.svg', category: 'Festive Items' },
  { index: 24, name: 'Snow Globe', file: '24-snow-globe.svg', category: 'Festive Items' },
];

const CATEGORIES = ['All', 'Candy & Sweets', 'Cookies & Cakes', 'Drinks', 'Festive Items'] as const;
const SIZES = [48, 72, 112, 144] as const;

export default function ChristmasIconsPreview() {
  const [surface, setSurface] = useState<'dark' | 'light' | 'checker'>('dark');
  const [iconSize, setIconSize] = useState<(typeof SIZES)[number]>(112);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All');
  const [copiedFile, setCopiedFile] = useState<string | null>(null);

  const visibleIcons = useMemo(
    () =>
      category === 'All'
        ? CHRISTMAS_ICONS
        : CHRISTMAS_ICONS.filter((item) => item.category === category),
    [category]
  );

  const handleCopyPath = async (file: string) => {
    const publicPath = `/icons/christmas/${file}`;
    try {
      await navigator.clipboard.writeText(publicPath);
      setCopiedFile(file);
      setTimeout(() => setCopiedFile((prev) => (prev === file ? null : prev)), 1500);
    } catch {
      // Ignore clipboard failure in restricted iframes
    }
  };

  const previewStageClass =
    surface === 'light'
      ? 'bg-slate-100 border-slate-200'
      : surface === 'checker'
      ? 'border-white/10 bg-[linear-gradient(45deg,#1d1d1b_25%,transparent_25%),linear-gradient(-45deg,#1d1d1b_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#1d1d1b_75%),linear-gradient(-45deg,transparent_75%,#1d1d1b_75%)] bg-[length:20px_20px] bg-[position:0_0,0_10px,10px_-10px,-10px_0px] bg-[#121211]'
      : 'bg-[#080808] border-white/[0.06]';

  return (
    <div className="min-h-screen bg-[#080808] text-white font-sans px-4 py-6 sm:px-8">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/[0.07]">
          <div>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-white/50 hover:text-white transition-colors mb-3"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to App
            </Link>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Dream Arena Christmas Icon Pack
            </h1>
            <p className="text-xs sm:text-sm text-white/50 mt-1">
              24 standalone flat-vector SVG icons &bull; ViewBox 0 0 512 512 &bull; Solid colors &amp; transparent backgrounds &bull; Zero gradients or raster images
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Surface Switcher */}
            <div className="inline-flex items-center bg-[#121211] border border-white/[0.08] rounded-xl p-1 gap-1">
              {(['dark', 'light', 'checker'] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => setSurface(mode)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    surface === mode
                      ? 'bg-[#ef8a8a]/15 border border-[#ef8a8a]/30 text-[#ef8a8a]'
                      : 'border border-transparent text-white/45 hover:text-white/80'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>

            {/* Size Switcher */}
            <div className="inline-flex items-center bg-[#121211] border border-white/[0.08] rounded-xl p-1 gap-1">
              {SIZES.map((sz) => (
                <button
                  key={sz}
                  onClick={() => setIconSize(sz)}
                  className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black tracking-wider transition-all cursor-pointer ${
                    iconSize === sz
                      ? 'bg-[#0ea5e9]/15 border border-[#0ea5e9]/30 text-[#0ea5e9]'
                      : 'border border-transparent text-white/45 hover:text-white/80'
                  }`}
                >
                  {sz}px
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Notice about missing attached Christmas Stocking SVG */}
        <div className="mt-5 rounded-2xl border border-amber-400/25 bg-amber-400/[0.06] px-4 py-3 flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-300 flex-shrink-0 mt-0.5" />
          <div className="text-xs text-amber-100/90 leading-relaxed">
            <span className="font-black uppercase tracking-wider text-amber-300 mr-1.5">Preview Only:</span>
            Existing icons in the app have not been replaced. No Christmas Stocking SVG reference file was attached to this request, so icon #20 (<code className="font-mono text-amber-200">20-christmas-stocking.svg</code>) is currently a matching flat-vector version ready to be swapped verbatim once you upload your original file.
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="mt-5 flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => {
            const count =
              cat === 'All'
                ? CHRISTMAS_ICONS.length
                : CHRISTMAS_ICONS.filter((i) => i.category === cat).length;
            const active = category === cat;
            return (
              <button
                key={cat}
                onClick={() => setCategory(cat)}
                className={`px-3.5 py-1.5 rounded-xl border text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                  active
                    ? 'bg-[#ff2ec4]/15 border-[#ff2ec4]/30 text-[#ff2ec4]'
                    : 'bg-[#121211] border-white/[0.06] text-white/50 hover:text-white/80'
                }`}
              >
                {cat} ({count})
              </button>
            );
          })}
        </div>

        {/* 24-Icon Preview Grid */}
        <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 pb-16">
          {visibleIcons.map((icon) => {
            const src = `/icons/christmas/${icon.file}`;
            const isCopied = copiedFile === icon.file;
            return (
              <div
                key={icon.file}
                className={`rounded-[22px] border p-4 flex flex-col justify-between transition-all ${
                  icon.awaitingReference
                    ? 'bg-[#121211] border-amber-400/35'
                    : 'bg-[#121211] border-white/[0.06] hover:border-white/[0.15]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-[10px] font-black tracking-widest text-white/35">
                    #{String(icon.index).padStart(2, '0')}
                  </span>
                  <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.06] text-white/45">
                    {icon.awaitingReference ? 'Ref Pending' : icon.category}
                  </span>
                </div>

                {/* SVG Preview Stage */}
                <div
                  className={`rounded-2xl border flex items-center justify-center p-4 min-h-[176px] transition-colors ${previewStageClass}`}
                >
                  <img
                    src={src}
                    alt={icon.name}
                    width={iconSize}
                    height={iconSize}
                    style={{ width: iconSize, height: iconSize }}
                    className="object-contain select-none"
                    loading="lazy"
                  />
                </div>

                {/* Meta & Actions */}
                <div className="mt-3.5">
                  <div className="text-sm font-black tracking-tight text-white/95 truncate">
                    {icon.name}
                  </div>
                  <div className="text-[10px] font-mono text-white/35 truncate mt-0.5">
                    {icon.file}
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-white/[0.05] flex items-center justify-between gap-2">
                    <button
                      onClick={() => handleCopyPath(icon.file)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-[10px] font-black uppercase tracking-wider text-white/75 transition-all cursor-pointer"
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3 h-3 text-[#ef8a8a]" />
                          <span className="text-[#ef8a8a]">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Path</span>
                        </>
                      )}
                    </button>

                    <a
                      href={src}
                      download={icon.file}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-xl bg-[#ef8a8a]/10 hover:bg-[#ef8a8a]/20 border border-[#ef8a8a]/25 text-[10px] font-black uppercase tracking-wider text-[#ef8a8a] transition-all"
                    >
                      <Download className="w-3 h-3" />
                      <span>SVG</span>
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
