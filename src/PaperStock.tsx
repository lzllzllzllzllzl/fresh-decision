import { fruitVisual } from './lib/fruitCatalog';

type Props = {
  productId: string;
  quantity: number;
  sold: number;
  remaining: number;
  unit: string;
  blocked: boolean;
  expired: boolean;
  lastDay: boolean;
};

const BOXES_PER_SHEET = 5;
const MAX_SHEETS = 12;

/**
 * 存量纸格：一格代表 5 个销售单位。
 * 立着的纸格是今日结束后仍在库的数量，折下的纸格是今天预计卖掉的数量。
 */
export default function PaperStock({ productId, quantity, sold, remaining, unit, blocked, expired, lastDay }: Props) {
  const palette = fruitVisual(productId);
  const sheets = Math.max(0, Math.ceil(Math.max(0, quantity) / BOXES_PER_SHEET));
  const visible = Math.min(sheets, MAX_SHEETS);
  const hidden = sheets - visible;
  const standing = blocked || expired ? 0 : remaining <= 0 ? 0 : Math.min(visible, Math.max(1, Math.ceil(remaining / BOXES_PER_SHEET)));
  const tabWidth = Math.min(18, (196 - Math.max(0, visible - 1) * 3) / Math.max(1, visible));
  const stripWidth = visible * tabWidth + Math.max(0, visible - 1) * 3;
  const startX = (210 - stripWidth) / 2;

  const stateLabel = blocked
    ? '库存与销量待核对'
    : expired
      ? '可售期已结束'
      : remaining <= 0
        ? '预计今日清空'
        : lastDay
          ? `今日结束 · 预计剩 ${remaining}`
          : `预计剩 ${remaining}`;
  const detail = blocked
    ? `当前在库 ${quantity} ${unit}，库存与今日销量待核对`
    : expired
      ? `当前在库 ${quantity} ${unit}，可售期已结束`
      : `当前在库 ${quantity} ${unit}，预计今日售出 ${sold} ${unit}，今日后预计剩 ${remaining} ${unit}`;

  return <div className={`paper-stock ${remaining <= 0 && !blocked && !expired ? 'is-cleared' : ''}`} aria-hidden="true" title={detail}>
    <svg viewBox="0 0 210 34" aria-hidden="true" focusable="false">
      <ellipse cx="105" cy="29.5" rx={Math.max(16, stripWidth / 2)} ry="2.3" fill="#a27642" opacity=".13"/>
      <path d="M10 27.5H200" stroke="#c7b894" strokeWidth=".9" strokeDasharray="2 3"/>
      {Array.from({ length: visible }, (_, index) => {
        const x = startX + index * (tabWidth + 3);
        const isStanding = !blocked && !expired && index < standing;
        if (isStanding) {
          return <g className="stock-tab is-standing" key={index} transform={`translate(${x} 0)`}>
            <path d={`M0 27 L3 7 L${tabWidth - 2} 4 L${tabWidth - 4} 25Z`} fill={palette.base} stroke={palette.edge} strokeWidth=".85" strokeLinejoin="round"/>
            <path d={`M3 7 L${tabWidth - 2} 4 L${tabWidth - 1} 6.5 L4.5 9.5Z`} fill={palette.light} opacity=".95"/>
            <path d={`M4 11 L${tabWidth - 3} 8`} stroke={palette.light} strokeWidth=".7" opacity=".65"/>
            <path d={`M${tabWidth / 2 - 2} 15 L${tabWidth / 2 + 1} 12.5 L${tabWidth / 2 + 3} 16 L${tabWidth / 2} 18.5Z`} fill={palette.light} opacity=".55"/>
            <path d={`M${tabWidth - 4} 25 L${tabWidth - 2} 4`} stroke={palette.dark} strokeWidth=".65" opacity=".55"/>
          </g>;
        }
        return <g className="stock-tab is-folded" key={index} transform={`translate(${x} 0)`}>
          <path d={`M1 26 L4 21 L${tabWidth - 1} 19 L${tabWidth - 3} 24Z`} fill={blocked || expired ? '#d8cfba' : '#d2c6ab'} stroke="#9e8c6c" strokeWidth=".9" strokeDasharray="2 1.4" strokeLinejoin="round"/>
          <path d={`M4 21 L${tabWidth - 1} 19`} stroke="#f6f0df" strokeWidth=".8" opacity=".75"/>
          <path d={`M5 24 L${tabWidth - 2} 22`} stroke="#a99776" strokeWidth=".7" opacity=".55"/>
        </g>;
      })}
      {hidden > 0 && <text x="203" y="24" textAnchor="end" fontSize="8" fill="#8f8b76">+{hidden}</text>}
    </svg>
    <div className="paper-stock-meta">
      <span>存量 {quantity} {unit}{hidden > 0 ? ` · 另 ${hidden} 格` : ''}</span>
      <b>{stateLabel}</b>
    </div>
  </div>;
}
