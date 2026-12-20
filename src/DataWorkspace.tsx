import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Database, LoaderCircle, MessageCircle, Pencil, PencilLine, Plus, RefreshCw, ScanLine, Search, Settings2 } from 'lucide-react';
import {
  configFieldLabel, configFieldMeta, validateCandidateUnits, configFieldType, insertRequiredFields, riskOptions, formatDiffValue, type FieldType,
} from './lib/writeLogic';
import type { WritePreview } from './lib/writeTypes';
import { formatCell, formatLabels, type ColumnFormat } from './lib/dataView';
import { writeCommit, writePreview } from './lib/writeClient';
import { tableScopeLabel, type Scope } from './lib/recordScope';

const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');

type ColumnMeta = { name: string; type: string; label?: string; format?: ColumnFormat };
type TableMeta = { name: string; label: string; description: string; origin?: string; impact?: string; rows: number; columns: ColumnMeta[]; editable: string[]; insertable: boolean; scope?: Scope };
type TableList = { tables: TableMeta[]; source: string; asOf: string };
type TableRows = {
  table: string;
  label: string;
  description: string;
  origin?: string;
  impact?: string;
  updatedAt?: string | null;
  scope?: Scope;
  columns: string[];
  columnMeta?: { name: string; label?: string; format?: ColumnFormat }[];
  rows: Record<string, unknown>[];
  /** 与 rows 一一对应，这一行是否属于当前会话；只对会话表返回。 */
  mine?: boolean[];
  /** 会话表里一共有多少个会话的记录。 */
  sessions?: number;
  /** 当前只列了本会话的行。 */
  mineOnly?: boolean;
  total: number;
  limit: number;
  offset: number;
  editable: string[];
  insertable: boolean;
  source: string;
  asOf: string;
};

type Row = Record<string, unknown>;
type Editor = { mode: 'edit' | 'insert'; table: string; id: string; draft: Row; original: Row | null };

const sourceLabels: Record<string, string> = {
  manual: '手动', assistant: '助手提议', receipt: '售货单', undo: '撤销', image: '图片', text: '文字', seed: '种子', actual: '实际',
};
const kindLabels: Record<string, string> = {
  'sales.upsert': '销售流水', 'day_total.upsert': '当日总额', 'config.upsert': '修改配置', 'config.insert': '新增配置',
};
const csv = (value: unknown) => String(value ?? '').split(/[,，]/).map(item => item.trim()).filter(Boolean).join(',');
const isTrue = (value: unknown) => value === true || value === 'true' || value === 't';

function DataCell({ value, column, table, mine, format, technical }: { value: unknown; column: string; table: string; mine?: boolean; format?: ColumnFormat; technical: boolean }) {
  if (value === null || value === undefined) return <span className="data-null">—</span>;
  // 会话表里当前会话的行：会话 ID 只显示前 8 位，靠这个标签认出“本会话”。
  if (column === 'session_id' && mine) return <span className="data-session"><span className="data-mine">本会话</span>{String(value)}</span>;
  if (column === 'source' && ['write_audit', 'daily_sales_actual', 'sales_day_totals', 'sales_imports'].includes(table)) return sourceLabels[String(value)] ?? String(value);
  if (column === 'kind' && table === 'write_audit') return kindLabels[String(value)] ?? String(value);
  if (typeof value === 'object') {
    return <details className="data-json"><summary>JSON</summary><pre>{JSON.stringify(value, null, 2)}</pre></details>;
  }
  if (technical) return <span className="data-raw">{String(value)}</span>;
  const text = formatCell(value, format);
  return text.length > 36 ? <span title={text}>{text.slice(0, 36)}…</span> : text;
}

function FieldInput({ field, type, value, onChange }: { field: string; type: FieldType | undefined; value: string; onChange: (value: string) => void }) {
  if (type === 'boolean') {
    return <select value={value} onChange={event => onChange(event.target.value)}><option value="true">是</option><option value="false">否</option></select>;
  }
  if (type === 'risk') {
    return <select value={value} onChange={event => onChange(event.target.value)}>{riskOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>;
  }
  if (type === 'longtext') return <textarea value={value} maxLength={2000} onChange={event => onChange(event.target.value)} />;
  if (type === 'number' || type === 'integer' || type === 'nullable_number') {
    // 单位、范围和步长来自 configFieldMeta，和服务端校验用同一份。
    const meta = configFieldMeta[field];
    return <input type="number" min={meta?.min ?? 0} max={meta?.max} step={meta?.step ?? (type === 'number' ? 'any' : '1')} value={value} onChange={event => onChange(event.target.value)} />;
  }
  return <input value={value} maxLength={200} onChange={event => onChange(event.target.value)} />;
}

/** 比较表单和原值，只把真正改动的字段交给后端；数字和布尔按归一后的值比较。 */
function changedFields(table: string, fields: string[], draft: Row, original: Row | null) {
  const changes: Row = {};
  for (const field of fields) {
    const type = configFieldType(table, field);
    const before = original?.[field] ?? null;
    const after = String(draft[field] ?? '').trim();
    let same: boolean;
    if (type === 'boolean') same = isTrue(before) === (after === 'true');
    else if (type === 'number' || type === 'integer' || type === 'nullable_number') {
      same = before === null || before === '' ? after === '' : Number(before) === Number(after);
    } else if (type === 'csv') same = csv(before) === csv(after);
    else same = before === null ? after === '' : String(before) === after;
    if (!same) changes[field] = after;
  }
  return changes;
}

export default function DataWorkspace({ sessionId, onConfigChanged, onNeedToken, tableRequest, onGoSales, onAsk }: {
  sessionId: string;
  onConfigChanged?: () => void;
  onNeedToken?: () => void;
  /** 其他页面要求打开某张表（比如全链路页的“修改配置”）；nonce 让重复点击同一张表也能生效。 */
  tableRequest?: { name: string; nonce: number } | null;
  onGoSales?: () => void;
  onAsk?: (text: string) => void;
}) {
  const [tables, setTables] = useState<TableMeta[]>([]);
  const [selected, setSelected] = useState('batches');
  const [data, setData] = useState<TableRows | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [limit, setLimit] = useState(50);
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState('');
  // 业务视图：中文列名 + 金额/日期/百分比格式；技术视图：原始字段名、类型和原始值。
  const [view, setView] = useState<'business' | 'technical'>('business');
  // 会话表可以只看本会话；默认仍列出本店全部会话，方便对照。
  const [mineOnly, setMineOnly] = useState(false);
  const [lastSync, setLastSync] = useState('');
  const [version, setVersion] = useState(0);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [preview, setPreview] = useState<WritePreview | null>(null);
  const [writeError, setWriteError] = useState('');
  const [writeBusy, setWriteBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!tableRequest) return;
    setSelected(tableRequest.name); setOffset(0); setSearch(''); setNotice('');
  }, [tableRequest]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setInterval> | undefined;
    // 换表后先清掉上一张表的内容：行数、列数和范围说明必须和下面显示的表一致，读回来之前显示“正在读取”。
    setData(current => current && current.table !== selected ? null : current);
    setLoading(true);
    const run = async () => {
      try {
        const [listResponse, rowsResponse] = await Promise.all([
          fetch(`${API_BASE}/api/tables`, { signal: controller.signal }),
          fetch(`${API_BASE}/api/tables?table=${selected}&limit=${limit}&offset=${offset}&sessionId=${sessionId}${mineOnly ? '&mine=1' : ''}`, { signal: controller.signal }),
        ]);
        if (!listResponse.ok || !rowsResponse.ok) throw new Error('数据库未连接');
        const list = await listResponse.json() as TableList;
        const rows = await rowsResponse.json() as TableRows;
        setTables(list.tables);
        setData(rows);
        setError('');
        setLastSync(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
      } catch (err) {
        if ((err as Error).name !== 'AbortError') setError('数据库未连接，暂时无法读取底表。');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    };
    void run();
    if (autoRefresh) timer = setInterval(() => void run(), 10000);
    return () => { controller.abort(); if (timer) clearInterval(timer); };
  }, [selected, limit, offset, autoRefresh, version, mineOnly]);

  const selectedMeta = tables.find(table => table.name === selected);
  const editable = data?.editable ?? selectedMeta?.editable ?? [];
  const insertable = data?.insertable ?? selectedMeta?.insertable ?? false;
  const filtered = useMemo(() => {
    if (!data) return [];
    const keyword = search.trim().toLowerCase();
    if (!keyword) return data.rows;
    return data.rows.filter(row => Object.values(row).some(value => JSON.stringify(value ?? '').toLowerCase().includes(keyword)));
  }, [data, search]);

  function openEditor(table: string, row: Row | null, preset: Row = {}) {
    const draft: Row = {};
    for (const field of tables.find(item => item.name === table)?.editable ?? []) {
      const value = row?.[field];
      draft[field] = value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    }
    Object.assign(draft, preset);
    if (!row && table === 'catalog_candidates' && draft.active === '') draft.active = 'true';
    if (!row && table === 'catalog_candidates' && draft.loss_risk === '') draft.loss_risk = 'medium';
    setSelected(table); setOffset(0); setSearch('');
    setEditor({ mode: row ? 'edit' : 'insert', table, id: row ? String(row.id) : '', draft, original: row });
    setPreview(null); setWriteError('');
  }
  function patchDraft(field: string, value: string) {
    setEditor(current => current ? { ...current, draft: { ...current.draft, [field]: value } } : current);
    setPreview(null);
  }
  async function runPreview() {
    if (!editor) return;
    // 选品候选先在前端核对销售单位与采购单位，和服务端用同一条规则。
    if (editor.table === 'catalog_candidates') {
      const unitErrors = validateCandidateUnits(editor.mode === 'insert' ? editor.draft : { ...editor.original, ...editor.draft });
      if (unitErrors.length) { setWriteError(unitErrors.join('；')); return; }
    }
    setWriteBusy(true); setWriteError('');
    try {
      if (editor.mode === 'insert') {
        const values = Object.fromEntries(Object.entries(editor.draft).filter(([, value]) => String(value).trim() !== ''));
        setPreview(await writePreview('config.insert', { table: editor.table, id: editor.id.trim(), values }, sessionId));
      } else {
        const changes = changedFields(editor.table, editorFields, editor.draft, editor.original);
        if (!Object.keys(changes).length) { setWriteError('没有字段发生变化。'); return; }
        setPreview(await writePreview('config.upsert', { table: editor.table, id: editor.id, changes }, sessionId));
      }
    } catch (err) {
      if ((err as Error).name === 'WriteTokenMissing') onNeedToken?.();
      else setWriteError(err instanceof Error ? err.message : '预览失败');
    } finally { setWriteBusy(false); }
  }
  async function runCommit() {
    if (!preview) return;
    setWriteBusy(true); setWriteError('');
    try {
      const result = await writeCommit(preview.previewId, sessionId);
      setEditor(null); setPreview(null);
      setNotice(`已写入：${result.summary}`);
      setVersion(value => value + 1);
      onConfigChanged?.();
    } catch (err) {
      if ((err as Error).name === 'WriteTokenMissing') onNeedToken?.();
      else setWriteError(err instanceof Error ? err.message : '写入失败');
    } finally { setWriteBusy(false); }
  }

  const editorMeta = editor ? tables.find(item => item.name === editor.table) : undefined;
  const editorFields = editorMeta?.editable ?? [];
  const required = editor ? insertRequiredFields(editor.table) : [];
  const editableTables = tables.filter(table => table.editable.length > 0);
  const tabButton = (table: TableMeta) => <button key={table.name} className={selected === table.name ? 'active' : ''} onClick={() => { setSelected(table.name); setOffset(0); setSearch(''); setNotice(''); }}>
    {table.label}<small>{table.rows}</small>
  </button>;

  return <div className="data-workspace">
    <section className="data-head">
      <div>
        <span className="eyebrow">NEON TABLES <span>实时视图 · 可写入</span></span>
        <h2>数据底表</h2>
        <p>店长可以直接看到网站背后的 Neon 表。想改数据从这里进：录销售流水、改经营配置、或直接对助手说。每次写入都先预览再确认。</p>
      </div>
      <span className="data-badge"><Database size={13} />白名单 · 写入需口令</span>
    </section>

    <section className="data-write-panel">
      <div className="data-write-head"><PencilLine size={16} /><strong>写入数据</strong><span>三个入口，都要先预览变更、再用门店口令确认</span></div>
      <div className="data-write-paths">
        <button className="data-write-path" onClick={() => onGoSales?.()}>
          <span className="data-write-icon"><ScanLine size={17} /></span>
          <span><strong>录销售流水</strong><small>上传售货单或手动填写，保存后预览并写入实际流水；当天的流水明天起参与单品预测</small></span>
          <ArrowRight size={15} />
        </button>
        <button className="data-write-path" onClick={() => onAsk?.('今天蓝莓卖了10盒，车厘子卖了2盒单价60元，帮我记下来')}>
          <span className="data-write-icon"><MessageCircle size={17} /></span>
          <span><strong>对助手说</strong><small>说出售数，助手整理成写入提案，你确认后才记入流水</small></span>
          <ArrowRight size={15} />
        </button>
        <div className="data-write-path is-config">
          <span className="data-write-icon"><Settings2 size={17} /></span>
          <span className="data-write-config-text"><strong>改经营配置</strong><small>选品、投放、获客、客服四个节点用的参数</small></span>
          <div className="data-write-chips">
            {editableTables.map(table => <button key={`edit-${table.name}`} className="edit" onClick={() => { setSelected(table.name); setOffset(0); setSearch(''); }}><Pencil size={11} />编辑{table.label}</button>)}
            {editableTables.filter(table => table.insertable).map(table => <button key={table.name} onClick={() => openEditor(table.name, null)}><Plus size={11} />新增{table.label}</button>)}
          </div>
        </div>
      </div>
    </section>

    <div className="data-meta">
      <span className={`data-dot ${error ? 'offline' : ''}`} />
      {error ? '数据库未连接' : `Neon PostgreSQL · 最后同步 ${lastSync || '—'}`}
      <span>{selectedMeta?.rows ?? 0} 行 · {selectedMeta?.columns.length ?? 0} 列{editable.length ? ` · ${editable.length} 列可编辑` : ''} · {data?.mineOnly ? '只看本会话' : tableScopeLabel(data?.scope ?? selectedMeta?.scope, data?.sessions)}</span>
    </div>
    {data && <div className="data-table-meta">
      <span><b>用途</b>{data.description}</span>
      <span><b>来源</b>{data.origin ?? '—'}</span>
      <span><b>更新</b>{data.updatedAt ? new Date(data.updatedAt).toLocaleString('zh-CN', { hour12: false }) : '无时间列'}</span>
      <span><b>可编辑</b>{editable.length ? editable.map(field => configFieldLabel(selected, field)).join('、') : '只读'}</span>
      <span><b>影响</b>{data.impact ?? '—'}</span>
    </div>}

    <div className="data-toolbar">
      <div className="data-tabs">
        {editableTables.length > 0 && <span className="data-tabs-label">可编辑</span>}
        {editableTables.map(tabButton)}
        <span className="data-tabs-label">只读</span>
        {tables.filter(table => table.editable.length === 0).map(tabButton)}
      </div>
      <div className="data-actions">
        <div className="data-view-toggle" role="group" aria-label="视图切换">
          <button className={view === 'business' ? 'on' : ''} onClick={() => setView('business')}>业务视图</button>
          <button className={view === 'technical' ? 'on' : ''} onClick={() => setView('technical')}>技术视图</button>
        </div>
        <label className="data-search"><Search size={13} /><input aria-label="搜索当前表" placeholder="搜索当前表…" value={search} onChange={event => setSearch(event.target.value)} /></label>
        {insertable && <button className="data-new-btn" onClick={() => openEditor(selected, null)}><Plus size={13} />新增一行</button>}
        {editable.length === 0 && !error && <span className="data-readonly-hint">这张表只读</span>}
        {(selectedMeta?.scope === 'session' || data?.scope === 'session') && <button className={mineOnly ? 'on' : ''} onClick={() => { setMineOnly(value => !value); setOffset(0); }}>{mineOnly ? '只看本会话：开' : '只看本会话：关'}</button>}
        <button className={autoRefresh ? 'on' : ''} onClick={() => setAutoRefresh(value => !value)}>{autoRefresh ? '实时：开' : '实时：关'}</button>
        <button onClick={() => { setRefreshing(true); setVersion(value => value + 1); }} disabled={refreshing}><RefreshCw size={13} className={refreshing ? 'spin' : ''} />刷新</button>
      </div>
    </div>

    {notice && <div className="data-notice" role="status"><Check size={14} />{notice}<button aria-label="关闭提示" onClick={() => setNotice('')}>×</button></div>}
    {error && <div className="data-error">{error} 请确认 Neon 连接可用，或稍后再试。</div>}
    {!error && data && <div className="data-table-wrap">
      <table className="data-table">
        <thead><tr><th>#</th>{data.columns.map(column => {
          const meta = data.columnMeta?.find(item => item.name === column);
          return <th key={column}>{view === 'business' ? meta?.label ?? column : column}<small>{view === 'business' ? meta?.format ? formatLabels[meta.format] : '文本' : selectedMeta?.columns.find(item => item.name === column)?.type}</small></th>;
        })}{editable.length > 0 && <th className="data-actions-col">操作</th>}</tr></thead>
        <tbody>{filtered.map((row, index) => <tr key={index}>
          <td>{offset + index + 1}</td>
          {data.columns.map(column => {
            const meta = data.columnMeta?.find(item => item.name === column);
            return <td key={column}><DataCell value={row[column]} column={column} table={selected} mine={data.mine?.[index]} format={meta?.format} technical={view === 'technical'} /></td>;
          })}
          {editable.length > 0 && <td className="data-actions-col"><div className="data-edit-cell">
            {selected === 'catalog_candidates' && <button className="data-edit-btn" disabled={writeBusy} onClick={() => openEditor(selected, row, { active: isTrue(row.active) ? 'false' : 'true' })}>{isTrue(row.active) ? '停用' : '启用'}</button>}
            <button className="data-edit-btn" disabled={writeBusy} onClick={() => openEditor(selected, row)}><Pencil size={11} />编辑</button>
          </div></td>}
        </tr>)}</tbody>
      </table>
      {filtered.length === 0 && <div className="data-empty">{search ? '没有匹配的行' : '这张表还没有数据'}</div>}
    </div>}
    {!error && loading && !data && <div className="data-empty">正在读取 Neon 底表…</div>}

    {data && <div className="data-pager">
      <button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>上一页</button>
      <span>第 {offset + 1}–{Math.min(offset + limit, data.total)} 条，共 {data.total} 条</span>
      <button disabled={offset + limit >= data.total} onClick={() => setOffset(offset + limit)}>下一页</button>
    </div>}

    <p className="data-note">店铺、商品、批次、销售、行情等表只读；选品候选、投放渠道、客群、客服政策四张配置表可以编辑，预览变更后用门店口令确认，每次写入都记在「写入审计」。{autoRefresh ? '每 10 秒自动刷新。' : '自动刷新已关闭。'}经营记录、销售录入、投放记录、写入审计按浏览器会话保存，这里列出的是本店全部会话的行，标“本会话”的是当前浏览器会话；其余的表全店共用。</p>

    {editor && <div className="data-modal-backdrop" onClick={() => { if (!writeBusy) setEditor(null); }}>
      <div className="data-modal" role="dialog" aria-modal="true" aria-label={editor.mode === 'insert' ? '新增配置行' : '编辑配置行'} onClick={event => event.stopPropagation()}>
        <h3>{editor.mode === 'insert' ? `新增：${editorMeta?.label ?? editor.table}` : `编辑：${editorMeta?.label ?? editor.table} / ${editor.id}`}</h3>
        <p>{editorMeta?.description}。改完后先预览，确认才写入；全链路页会用新配置重新计算。</p>
        <div className="data-modal-grid">
          {editor.mode === 'insert' && <label className="wide">ID（小写字母、数字、短横线）<input value={editor.id} maxLength={40} placeholder="比如 strawberry-new" onChange={event => { setEditor(current => current ? { ...current, id: event.target.value } : current); setPreview(null); }} /></label>}
          {editorFields.map(field => {
            const type = configFieldType(editor.table, field);
            const meta = configFieldMeta[field];
            return <label key={field} className={type === 'longtext' ? 'wide' : undefined}>
              {configFieldLabel(editor.table, field)}{meta?.unit && <em className="field-unit">{meta.unit}</em>}{editor.mode === 'insert' && required.includes(field) && <em>必填</em>}
              <FieldInput field={field} type={type} value={String(editor.draft[field] ?? '')} onChange={value => patchDraft(field, value)} />
              {(meta?.hint || (meta?.min !== undefined || meta?.max !== undefined)) && <small className="field-hint">{meta?.hint ?? `范围 ${meta?.min ?? 0}–${meta?.max ?? '不限'}`}</small>}
            </label>;
          })}
        </div>
        {writeError && <p className="write-error">{writeError}</p>}
        {preview && <div className="write-diff">
          <div className="write-summary">{preview.summary}</div>
          {preview.rows.map(row => <div className="write-diff-row" key={row.key}><span>{row.label}</span><b>{formatDiffValue(row.before)}</b><i>→</i><b>{formatDiffValue(row.after)}</b></div>)}
          {preview.warnings.map((warning, index) => <p className="write-warning" key={index}>{warning}</p>)}
        </div>}
        <div className="data-modal-actions">
          {!preview && <button className="primary" disabled={writeBusy || (editor.mode === 'insert' && !editor.id.trim())} onClick={() => void runPreview()}>{writeBusy ? <LoaderCircle size={13} className="spin" /> : <ScanLine size={13} />}预览变更</button>}
          {preview && <button className="primary" disabled={writeBusy} onClick={() => void runCommit()}>{writeBusy ? <LoaderCircle size={13} className="spin" /> : <Check size={13} />}确认写入</button>}
          {preview && <button disabled={writeBusy} onClick={() => setPreview(null)}>返回修改</button>}
          <button disabled={writeBusy} onClick={() => setEditor(null)}>关闭</button>
        </div>
        <p className="write-note">写入需要门店口令；大模型和页面都不能跳过确认。</p>
      </div>
    </div>}
  </div>;
}
