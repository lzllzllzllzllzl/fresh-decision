/**
 * 记录的范围和读取状态。会话表（经营记录、销售录入、投放记录、写入审计）只属于当前浏览器会话，
 * 换浏览器或清除站点数据就看不到；库存、流水、配置等表全店共用。示例记录不来自数据库。
 */
export type Scope = 'store' | 'session';

/** 从接口读取的三种情况。读取失败不能当成“还没有记录”。 */
export type LoadState = 'loading' | 'ready' | 'error';

export type RecordView =
  | { kind: 'loading' | 'failed' }
  /** elsewhere：其他会话里的记录数，用来区分“当前范围没有”和“整个店都还没有”；不知道时为 undefined。 */
  | { kind: 'empty'; elsewhere?: number }
  | { kind: 'list'; stale: boolean };

/**
 * 记录列表该显示什么：读到了就列表或空状态；没读到但手里有上次的记录，就继续显示并标注是旧的；
 * 既没读到也没有旧记录时，按读取中或读取失败区分，不落到“还没有记录”。
 * storeCount 是全店这张表的总行数（底表接口给的），用来判断别的会话有没有记录。
 */
export function recordsView(state: LoadState, count: number, storeCount?: number): RecordView {
  if (state === 'ready') {
    if (count) return { kind: 'list', stale: false };
    return { kind: 'empty', elsewhere: storeCount === undefined ? undefined : Math.max(0, storeCount) };
  }
  if (count > 0) return { kind: 'list', stale: true };
  return { kind: state === 'error' ? 'failed' : 'loading' };
}

/** 数据底表的范围说明：会话表列出的是本店全部会话的行，有会话数时一并写出来。 */
export function tableScopeLabel(scope: Scope | undefined, sessions?: number): string {
  if (scope !== 'session') return '全店共用';
  return sessions === undefined ? '本店全部会话' : `本店全部会话（${sessions} 个会话）`;
}
