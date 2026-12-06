/** The sell-by day is inclusive: a batch expiring today still has one saleable day. */
export function saleableDays(daysLeft: number) {
  return Number.isFinite(daysLeft) ? Math.max(0, Math.trunc(daysLeft) + 1) : 0;
}

export function freshnessLabel(daysLeft: number) {
  const days = saleableDays(daysLeft);
  return days === 0 ? '已过可售期' : days === 1 ? '今天最后可售' : `还可售 ${days} 天`;
}

export function calendarDay(date: string, offset: number) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + offset);
  return `${day.getUTCMonth() + 1}/${day.getUTCDate()}`;
}
