import { fruitVisual } from './lib/fruitCatalog';

type Props = {
  productId: string;
  quantity: number;
  unit: string;
  muted: boolean;
};

export const STOCK_UNITS_PER_PAPER = 5;
const MAX_PAPERS = 12;

/** 纸格只表示当前在库：一整格固定 5 个销售单位，尾格按不足 5 的数量缩窄。 */
export default function PaperStock({ productId, quantity, unit, muted }: Props) {
  const palette = fruitVisual(productId);
  const visibleQuantity = Math.min(quantity, MAX_PAPERS * STOCK_UNITS_PER_PAPER);
  const full = Math.floor(visibleQuantity / STOCK_UNITS_PER_PAPER);
  const tail = visibleQuantity % STOCK_UNITS_PER_PAPER;
  const overflow = quantity - visibleQuantity;
  const slots = full + Number(tail > 0);
  const pictured = [full > 0 && `${full} 整格`, tail > 0 && `${tail} ${unit}`].filter(Boolean).join(' + ');

  return <div className={`paper-stock${muted ? ' is-muted' : ''}`} aria-hidden="true">
    <div className="paper-stock-scale"><span>库存纸格 · 一整格 {STOCK_UNITS_PER_PAPER} {unit}</span><strong>{pictured || '暂无库存'}{overflow > 0 && ` · 另有 ${overflow} ${unit}`}</strong></div>
    {slots > 0 && <svg viewBox="0 0 210 30" preserveAspectRatio="xMinYMid meet" aria-hidden="true" focusable="false">
      <path d="M2 27H205" stroke="#c7b894" strokeWidth=".8" strokeDasharray="2 3"/>
      {Array.from({ length: slots }, (_, index) => {
        const isTail = index === full;
        const widthRatio = isTail ? tail / STOCK_UNITS_PER_PAPER : 1;
        return <g className={`stock-tab${isTail ? ' is-partial' : ''}`} key={index} transform={`translate(${3 + index * 17} 0) scale(${widthRatio} 1)`}>
          <path d="M.5 26 L3 5 L14.5 2.5 L12.5 24Z" fill={palette.base} stroke={palette.edge} strokeWidth=".85" strokeLinejoin="round"/>
          <path d="M3 5 L14.5 2.5 L14.5 5 L3 7.5Z" fill={palette.light} opacity=".95"/>
          <path d="M4.5 13 L8 10 L10.5 12.5 L7.5 16Z" fill={palette.light} opacity=".55"/>
          <path d="M12.5 24 L14.5 2.5" stroke={palette.dark} strokeWidth=".65" opacity=".55"/>
        </g>;
      })}
    </svg>}
  </div>;
}
