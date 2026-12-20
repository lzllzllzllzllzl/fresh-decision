/**
 * 数据底表的业务视图格式：金额、日期、百分比、布尔、JSON 统一显示。
 * 技术视图显示原始字段名和原始值，两者读的是同一批行。
 */
export type ColumnFormat = 'money' | 'date' | 'datetime' | 'int' | 'number' | 'percent' | 'bool' | 'json' | 'csv';

export const formatLabels: Record<ColumnFormat, string> = { money: '金额', date: '日期', datetime: '日期时间', int: '整数', number: '数值', percent: '百分比', bool: '是/否', json: 'JSON', csv: '列表' };

export function formatCell(value: unknown, format?: ColumnFormat): string {
  if (value === null || value === undefined || value === '') return '—';
  if (format === 'money') return `¥${Number(value).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (format === 'int') return Number(value).toLocaleString('zh-CN');
  if (format === 'number') return Number(value).toLocaleString('zh-CN', { maximumFractionDigits: 4 });
  if (format === 'percent') return `${(Number(value) * 100).toFixed(1)}%`;
  if (format === 'bool') return value === true || value === 'true' || value === 't' ? '是' : '否';
  if (format === 'date') return String(value).slice(0, 10);
  if (format === 'datetime') {
    const date = new Date(String(value));
    return Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : String(value);
  }
  if (format === 'json') return JSON.stringify(value);
  if (format === 'csv') return String(value).split(',').join('、');
  return String(value);
}
