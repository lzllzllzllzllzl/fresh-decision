import { useMemo, useState, type FormEvent } from 'react';
import { Check, LoaderCircle, Package, Undo2, X } from 'lucide-react';
import { offsetDate } from './lib/demo';
import { formatDiffValue, productShelfLifeDays, qualityLabels, writeProductNames } from './lib/writeLogic';
import type { Snapshot } from './lib/types';
import type { WriteKind, WritePreview } from './lib/writeTypes';
import { writeCommit, writePreview, writeUndo } from './lib/writeClient';

type Mode = 'shipment' | 'batch';
const money = (n: number) => n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qualityOptions = ['fresh', 'good', 'aging', 'last-day'] as const;

export default function RestockEntry({ sessionId, snapshot, onCommitted, onClose }: {
  sessionId: string;
  snapshot: Snapshot;
  onCommitted: (message?: string) => void;
  onClose: () => void;
}) {
  const products = snapshot.products;
  const first = products[0];
  const [mode, setMode] = useState<Mode>('shipment');
  const [productId, setProductId] = useState(first?.id ?? 'blueberry');
  const product = products.find(p => p.id === productId) ?? first;
  const shelf = productShelfLifeDays[productId] ?? 4;
  const [arrivalDate, setArrivalDate] = useState(offsetDate(snapshot.store.date, 1));
  const [arrivedOn, setArrivedOn] = useState(snapshot.store.date);
  const [sellBy, setSellBy] = useState(offsetDate(snapshot.store.date, shelf));
  const [quantity, setQuantity] = useState('');
  const [cost, setCost] = useState(String(product?.purchasePrice ?? ''));
  const [quality, setQuality] = useState<(typeof qualityOptions)[number]>('fresh');
  const [phase, setPhase] = useState<'form' | 'preview' | 'committing' | 'done'>('form');
  const [preview, setPreview] = useState<WritePreview | null>(null);
  const [error, setError] = useState('');
  const [lastAuditId, setLastAuditId] = useState<string | null>(null);
  const [lastSummary, setLastSummary] = useState('');
  const [notice, setNotice] = useState('');
  const [undoBusy, setUndoBusy] = useState(false);

  const kind: WriteKind = mode === 'shipment' ? 'shipment.insert' : 'batch.insert';
  const payload = useMemo(() => mode === 'shipment'
    ? { productId, arrivalDate, quantity: Number(quantity), cost: Number(cost) }
    : { productId, arrivedOn, sellBy, quantity: Number(quantity), cost: Number(cost), quality },
  [mode, productId, arrivalDate, arrivedOn, sellBy, quantity, cost, quality]);
  const incoming = snapshot.incoming.filter(item => item.productId === productId);

  function switchMode(next: Mode) {
    setMode(next);
    setPhase('form');
    setPreview(null);
    setError('');
    setNotice('');
  }
  function chooseProduct(id: string) {
    setProductId(id);
    const next = products.find(p => p.id === id);
    if (next) setCost(String(next.purchasePrice));
    setSellBy(offsetDate(arrivedOn, productShelfLifeDays[id] ?? 4));
  }
  function changeArrivedOn(value: string) {
    setArrivedOn(value);
    setSellBy(offsetDate(value, shelf));
  }
  function validate(): string {
    const qty = Number(quantity);
    if (!quantity.trim() || !Number.isInteger(qty) || qty <= 0) return '数量要填大于 0 的整数盒';
    const unitCost = Number(cost);
    if (cost.trim() === '' || !Number.isFinite(unitCost) || unitCost < 0) return '每盒成本要填不小于 0 的数字';
    if (mode === 'batch' && sellBy < arrivedOn) return '可售截止日不能早于到货日';
    return '';
  }
  async function loadPreview(event: FormEvent) {
    event.preventDefault();
    const problem = validate();
    if (problem) { setError(problem); return; }
    setError('');
    try {
      const result = await writePreview(kind, payload, sessionId);
      setPreview(result);
      setPhase('preview');
    } catch (err) {
      setError(err instanceof Error ? err.message : '预览失败');
    }
  }
  async function commit() {
    if (!preview) return;
    setError('');
    setPhase('committing');
    try {
      const result = await writeCommit(preview.previewId, sessionId);
      setLastAuditId(result.auditIds[0] ?? null);
      setLastSummary(preview.summary);
      setPhase('done');
      onCommitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : '写入失败');
      setPhase('preview');
    }
  }
  async function undo() {
    if (!lastAuditId) return;
    setUndoBusy(true);
    setError('');
    try {
      await writeUndo(lastAuditId, sessionId);
      onCommitted('已撤销刚才那笔补货录入，库存和在途恢复原样。');
      setPhase('form');
      setPreview(null);
      setLastAuditId(null);
      setLastSummary('');
      setQuantity('');
      setNotice('已撤销刚才那笔补货录入，库存和在途恢复原样。');
    } catch (err) {
      setError(err instanceof Error ? err.message : '撤销失败');
    } finally {
      setUndoBusy(false);
    }
  }
  function another() {
    setPhase('form');
    setPreview(null);
    setError('');
    setNotice('');
    setQuantity('');
  }

  return <div className="data-modal-backdrop" onClick={onClose}>
    <section className="data-modal restock-modal" role="dialog" aria-modal="true" aria-labelledby="restock-title" onClick={event => event.stopPropagation()}>
      <button className="modal-close" aria-label="关闭" onClick={onClose}><X size={20} /></button>
      <h3 id="restock-title">录入补货</h3>
      <p>订了货还没到记在途，已到店记到货批次。和销售录入一样，先看变更预览，确认后才会写入 Neon。</p>

      <div className="restock-tabs" role="tablist" aria-label="补货类型">
        <button type="button" role="tab" aria-selected={mode === 'shipment'} className={mode === 'shipment' ? 'active' : ''} onClick={() => switchMode('shipment')}>
          <strong>在途订货</strong><small>货还没到，明天或之后到货；次日补货卡会自动扣掉这笔</small>
        </button>
        <button type="button" role="tab" aria-selected={mode === 'batch'} className={mode === 'batch' ? 'active' : ''} onClick={() => switchMode('batch')}>
          <strong>到货入批</strong><small>货已经到店；生成新批次，进入今日定价卡和批次库存</small>
        </button>
      </div>

      {phase === 'done' ? <div className="restock-done">
        <p className="restock-success"><Check size={15} />已写入：{lastSummary}</p>
        <p className="restock-done-note">{mode === 'shipment' ? '这笔在途已记入，次日补货建议会扣掉它，不会重复进货。' : '新批次已生成，今日定价卡和批次库存已刷新。'}</p>
        {error && <p className="write-error">{error}</p>}
        <div className="data-modal-actions">
          {lastAuditId && <button type="button" disabled={undoBusy} onClick={() => void undo()}>{undoBusy ? <LoaderCircle size={13} className="spin" /> : <Undo2 size={13} />}撤销刚才这笔</button>}
          <button type="button" className="primary" onClick={another}><Package size={13} />再录一笔</button>
          <button type="button" onClick={onClose}>完成</button>
        </div>
      </div> : <form onSubmit={event => void loadPreview(event)}>
        <div className="data-modal-grid restock-grid">
          <label>商品
            <select value={productId} disabled={phase !== 'form'} onChange={event => chooseProduct(event.target.value)}>
              {products.map(item => <option key={item.id} value={item.id}>{item.name}（{item.spec}）</option>)}
            </select>
          </label>
          <label>数量（盒）
            <input type="number" min="1" step="1" value={quantity} disabled={phase !== 'form'} onChange={event => setQuantity(event.target.value)} placeholder={`例如 20`} required />
          </label>
          {mode === 'shipment' ? <>
            <label>到货日期
              <input type="date" value={arrivalDate} disabled={phase !== 'form'} onChange={event => setArrivalDate(event.target.value)} required />
            </label>
            <label>每盒成本（元）
              <input type="number" min="0" step="0.01" value={cost} disabled={phase !== 'form'} onChange={event => setCost(event.target.value)} required />
              <small className="restock-hint">默认按采购价 ¥{money(product?.purchasePrice ?? 0)}/盒，可改</small>
            </label>
          </> : <>
            <label>到货日
              <input type="date" value={arrivedOn} max={sellBy} disabled={phase !== 'form'} onChange={event => changeArrivedOn(event.target.value)} required />
            </label>
            <label>可售截止日
              <input type="date" value={sellBy} min={arrivedOn} disabled={phase !== 'form'} onChange={event => setSellBy(event.target.value)} required />
              <small className="restock-hint">按货架期 {shelf} 天默认推算，可改</small>
            </label>
            <label>品质
              <select value={quality} disabled={phase !== 'form'} onChange={event => setQuality(event.target.value as typeof quality)}>
                {qualityOptions.map(value => <option key={value} value={value}>{qualityLabels[value]}</option>)}
              </select>
            </label>
            <label>每盒成本（元）
              <input type="number" min="0" step="0.01" value={cost} disabled={phase !== 'form'} onChange={event => setCost(event.target.value)} required />
              <small className="restock-hint">默认按采购价 ¥{money(product?.purchasePrice ?? 0)}/盒，可改</small>
            </label>
          </>}
        </div>

        {incoming.length > 0 && <p className="restock-existing">当前 {writeProductNames[productId] ?? product?.name} 在途：{incoming.map(item => `${item.date.slice(5).replace('-', '/')} 到货 ${item.quantity} 盒`).join(' · ')}</p>}

        {preview && <div className="write-diff restock-preview">
          <span className="write-summary">{preview.summary}</span>
          {preview.rows.map(row => <div className="write-diff-row" key={row.key}>
            <span>{row.label}</span>
            <b>{formatDiffValue(row.before)}</b><i>→</i><b>{formatDiffValue(row.after)}</b>
          </div>)}
          {preview.warnings.map((warning, index) => <p className="write-warning" key={index}>{warning}</p>)}
        </div>}
        {notice && <p className="restock-notice">{notice}</p>}
        {error && <p className="write-error">{error}</p>}

        <div className="data-modal-actions">
          {phase === 'form' && <button type="submit" className="primary"><Check size={13} />查看变更预览</button>}
          {phase === 'preview' && <>
            <button type="button" className="primary" onClick={() => void commit()}><Check size={13} />确认写入</button>
            <button type="button" onClick={() => { setPhase('form'); setPreview(null); setError(''); }}>返回修改</button>
          </>}
          {phase === 'committing' && <button type="button" className="primary" disabled><LoaderCircle size={13} className="spin" />写入中…</button>}
          <button type="button" onClick={onClose}>取消</button>
        </div>
        <p className="write-note">写入后可在批次库存页看到变化；本次写入可在成功提示里撤销。</p>
      </form>}
    </section>
  </div>;
}
