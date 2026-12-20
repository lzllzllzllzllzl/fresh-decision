import { useState } from 'react';
import { Check, LoaderCircle, X } from 'lucide-react';
import type { WritePreview, WriteProposal } from './lib/writeTypes';
import { writeCommit, writePreview } from './lib/writeClient';
import { formatDiffValue } from './lib/writeLogic';

export default function WriteProposalCard({ proposal, sessionId, disabled, onCommitted, onNeedToken }: {
  proposal: WriteProposal;
  sessionId: string;
  disabled?: boolean;
  onCommitted: () => void;
  onNeedToken: () => void;
}) {
  const [phase, setPhase] = useState<'idle' | 'preview' | 'committing' | 'committed' | 'cancelled'>('idle');
  const [preview, setPreview] = useState<WritePreview | null>(null);
  const [error, setError] = useState('');

  async function loadPreview() {
    setError('');
    try {
      setPreview(await writePreview(proposal.kind, proposal.payload, sessionId));
      setPhase('preview');
    } catch (err) {
      if ((err as Error).name === 'WriteTokenMissing') { onNeedToken(); return; }
      setError(err instanceof Error ? err.message : '预览失败');
    }
  }

  async function commit() {
    if (!preview) return;
    setError('');
    setPhase('committing');
    try {
      await writeCommit(preview.previewId, sessionId);
      setPhase('committed');
      onCommitted();
    } catch (err) {
      if ((err as Error).name === 'WriteTokenMissing') { onNeedToken(); setPhase('preview'); return; }
      setError(err instanceof Error ? err.message : '写入失败');
      setPhase('preview');
    }
  }

  if (phase === 'cancelled') return <div className="write-card muted"><X size={13} />已取消写入</div>;
  if (phase === 'committed') return <div className="write-card committed"><Check size={14} />已写入：{proposal.summary}</div>;

  return <div className="write-card">
    <div className="write-card-head"><span className="write-label">写入提案</span><span className="write-summary">{proposal.summary}</span></div>
    {proposal.warnings.map((warning, index) => <p className="write-warning" key={index}>{warning}</p>)}
    {preview && <div className="write-diff">
      {preview.rows.length ? preview.rows.map(row => <div className="write-diff-row" key={row.key}>
        <span>{row.label}</span>
        <b>{formatDiffValue(row.before)}</b><i>→</i><b>{formatDiffValue(row.after)}</b>
      </div>) : <p className="write-warning">没有字段变化。</p>}
      {preview.warnings.map((warning, index) => <p className="write-warning" key={index}>{warning}</p>)}
    </div>}
    {error && <p className="write-error">{error}</p>}
    <div className="write-actions">
      {phase === 'idle' && <button className="write-primary" disabled={disabled} onClick={() => void loadPreview()}>查看变更</button>}
      {phase === 'preview' && <>
        <button className="write-primary" disabled={disabled} onClick={() => void commit()}><Check size={13} />确认写入</button>
        <button className="write-quiet" onClick={() => setPhase('cancelled')}><X size={13} />取消</button>
      </>}
      {phase === 'committing' && <button className="write-primary" disabled><LoaderCircle size={13} className="spin" />写入中…</button>}
    </div>
    <p className="write-note">大模型只生成提案，确认后才会写数据库。</p>
  </div>;
}
