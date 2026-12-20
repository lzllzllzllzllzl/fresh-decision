import { ArrowRight, BadgeCheck, BookOpen, CalendarDays, Check, ClipboardList, Clock, LoaderCircle, Plus, RefreshCw, Sparkles, Stamp, TrendingDown } from 'lucide-react';
import type { ActionRecord, Scenario, Strategy } from './lib/types';
import { recordsView, type LoadState } from './lib/recordScope';
import { actualFields, pendingItems } from './lib/review';

type Props = {
  records: ActionRecord[];
  /** 经营记录的读取情况：读取失败时要和“还没有记录”分开显示。 */
  loadState: LoadState;
  /** 全店经营记录的总行数（底表接口给的），用来区分“本会话没有”和“整个店都还没有”；读不到时不传。 */
  storeCount?: number;
  strategyNames: Record<Strategy, string>;
  scenarios: { id: Scenario; label: string; detail: string }[];
  money: (n: number) => string;
  onBackfill: (record: ActionRecord) => void;
  /** 按已核实结果进入下一轮：先确认将采用哪些实际数据和情景。 */
  onNextRound: (record: ActionRecord) => void;
  onRetry: () => void;
  onReview: () => void;
  onGoToday: () => void;
};

const EXAMPLE_DATE = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

const EXAMPLE = {
  createdAt: `${EXAMPLE_DATE}T13:28:25+08:00`,
  strategy: '平衡经营',
  scenario: '日常经营',
  pricingCount: 6,
  restockCount: 26,
  purchaseAmount: 588,
  estimatedRevenue: 3063.08,
  actualRevenue: 2930,
  actualWaste: 0,
  note: '旧批蓝莓 26 盒按 12.94 元全部售出；新批售出 27 盒、剩 17 盒；实际只进了 8 盒蓝莓；下午下雨，门口施工，散客比预期少；当天没有报损。',
  pricing: [
    ['蓝莓 旧批', '¥12.94'],
    ['车厘子 旧批', '¥40.92'],
    ['小番茄 旧批', '¥12.26'],
  ],
  restock: '蓝莓 10 盒 · 车厘子 14 盒 · 小番茄 2 盒',
  review: '预期 ¥3,063.08，实际 ¥2,930，差 -¥133.08（-4.3%）；报损 0，与 26 盒临期蓝莓售罄一致。蓝莓实际只进 8 盒（方案 10 盒），新批剩 17 盒（方案预计 15 盒）。本会话没有单品销量单据，不能把差异归因到具体品类；下雨与施工可能有关，但不足以确认因果。下一轮先核实实余，再按低情景重算。',
};

function monthDay(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--.--';
  return date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' }).replace('/', '.');
}

function clock(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '13:28';
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function signedMoney(value: number, money: (n: number) => string) {
  return `${value >= 0 ? '+' : '-'}¥${money(Math.abs(value))}`;
}

export default function HistoryWorkspace({ records, loadState, storeCount, strategyNames, scenarios, money, onBackfill, onNextRound, onRetry, onReview, onGoToday }: Props) {
  const sorted = [...records].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  const filled = sorted.filter(record => record.actuals);
  const actualTotal = filled.reduce((sum, record) => sum + (record.actuals?.revenue ?? 0), 0);
  const latest = filled[0];
  const latestDiff = latest ? (latest.actuals?.revenue ?? 0) - latest.plan.estimatedTodayRevenue : null;
  const latestPct = latest && latest.plan.estimatedTodayRevenue ? (latestDiff! / latest.plan.estimatedTodayRevenue) * 100 : null;
  const view = recordsView(loadState, sorted.length, storeCount);
  // 没读到记录时，概览里的数字不代表“没有”，显示成 —。
  const count = (value: number) => (view.kind === 'list' ? value : '—');

  return (
    <div className="history-workspace">
      <section className="history-overview" aria-label="复盘概览">
        <div>
          <span>本会话记录</span>
          <strong>{count(sorted.length)}</strong>
          <p>最近 12 条 · 只含当前浏览器会话</p>
        </div>
        <div>
          <span>已回填</span>
          <strong>{count(filled.length)}</strong>
          <p>{view.kind !== 'list' ? '等待读取' : sorted.length ? `${Math.round((filled.length / sorted.length) * 100)}% 完成` : '从今日经营开始'}</p>
        </div>
        <div>
          <span>实际销售额合计</span>
          <strong>{view.kind === 'list' && filled.length ? `¥${money(actualTotal)}` : '—'}</strong>
          <p>仅统计已回填记录</p>
        </div>
        <div>
          <span>最近一次偏差</span>
          <strong className={latestDiff === null ? '' : latestDiff < 0 ? 'negative' : 'positive'}>{view.kind === 'list' && latestDiff !== null ? signedMoney(latestDiff, money) : '—'}</strong>
          <p>{view.kind !== 'list' ? '等待读取' : latestPct === null ? '等待回填' : `${latestPct >= 0 ? '+' : ''}${latestPct.toFixed(1)}% · 对比方案预估`}</p>
        </div>
      </section>

      <div className="history-method" aria-label="复盘方法">
        <span><b>01</b>先对照预期与实际</span>
        <span><b>02</b>再核对执行偏差</span>
        <span><b>03</b>最后记录外部因素</span>
      </div>

      <article className="history-example">
        <span className="example-stamp" aria-label="示例记录">示例<small>DEMO</small></span>
        <div className="history-example-head">
          <div>
            <span className="history-kicker"><Stamp size={13}/>示例记录 · 演示数据</span>
            <h2>从采用方案到复盘，一条记录长这样</h2>
            <p>三个品类的一天：先采用定价与补货方案，再回填实际结果，最后让助手对照复盘。</p>
          </div>
          <span className="example-date"><CalendarDays size={13}/>{monthDay(EXAMPLE.createdAt)} · {clock(EXAMPLE.createdAt)}</span>
        </div>

        <div className="example-grid">
          <section>
            <span className="history-label"><BookOpen size={12}/>采用的方案</span>
            <h3>{EXAMPLE.strategy}<span>{EXAMPLE.scenario}</span></h3>
            <div className="example-facts">
              <div><span>批次报价</span><strong>{EXAMPLE.pricingCount} 条</strong></div>
              <div><span>新增采购</span><strong>{EXAMPLE.restockCount} 盒</strong></div>
              <div><span>采购金额</span><strong>¥{money(EXAMPLE.purchaseAmount)}</strong></div>
            </div>
            <details className="history-plan">
              <summary>查看采用的价格与采购量</summary>
              <div className="history-plan-tags">
                {EXAMPLE.pricing.map(([label, price]) => <span key={label}>{label}<b>{price}</b></span>)}
              </div>
              <p className="history-plan-note">另有 3 个新批次按当日建议价；采购 {EXAMPLE.restock}。</p>
            </details>
          </section>

          <section>
            <span className="history-label"><BadgeCheck size={12}/>实际结果</span>
            <div className="example-result">
              <strong>¥{money(EXAMPLE.actualRevenue)}</strong>
              <span>实际销售额</span>
              <em>报损 {EXAMPLE.actualWaste} 盒</em>
            </div>
            <p className="example-note">{EXAMPLE.note}</p>
          </section>
        </div>

        <div className="example-review">
          <span className="history-label"><Sparkles size={12}/>助手复盘（节选）</span>
          <p>{EXAMPLE.review}</p>
        </div>
        <footer className="example-foot">
          <span><Check size={12}/>示例为演示数据，不会写入你的经营记录。</span>
          <span>预期与实际对得上，复盘才有下一轮的输入。</span>
        </footer>
      </article>

      <div className="history-list-head">
        <div>
          <span className="history-label"><ClipboardList size={12}/>本会话的复盘记录</span>
          <h2>每一次采用，都留下可对照的结果</h2>
          <p className="history-scope">经营记录按浏览器会话保存：这里只显示当前会话采用的方案，换浏览器或清除站点数据后看不到它们。上方那条是示例，不计入下面的条数。</p>
        </div>
        <span>{view.kind==='list'?`${sorted.length} 条`:view.kind==='empty'?'0 条':view.kind==='failed'?'读取失败':'读取中…'}</span>
      </div>

      {view.kind === 'failed' && <div className="history-empty is-error" role="alert">
        <span className="history-empty-icon"><RefreshCw size={22}/></span>
        <div>
          <h3>经营记录暂时读不到</h3>
          <p>数据库没有响应，已保存的记录并没有丢。这和“还没有记录”不是一回事，请重新读取。</p>
        </div>
        <button onClick={onRetry}>重新读取<RefreshCw size={14}/></button>
      </div>}
      {view.kind === 'loading' && <div className="history-empty" role="status">
        <span className="history-empty-icon"><LoaderCircle size={22} className="spin"/></span>
        <div><h3>正在读取本会话的经营记录</h3><p>读到后会显示在这里。</p></div>
      </div>}
      {view.kind === 'empty' && <div className="history-empty">
        <span className="history-empty-icon"><ClipboardList size={22}/></span>
        <div>
          <h3>{view.elsewhere ? '当前会话还没有经营记录' : view.elsewhere === 0 ? '还没有任何会话采用过方案' : '这个会话还没有经营记录'}</h3>
          <p>{view.elsewhere
            ? `本店其他会话已经采用过方案（共 ${view.elsewhere} 条，可在“数据底表 → 经营记录”查看）。经营记录按会话保存，在今日经营采用一次方案，这里就会出现这个会话的第一条记录。`
            : view.elsewhere === 0
              ? '在今日经营采用一次方案，就会生成第一条经营记录；上方那条只是示例。'
              : '示例记录已经展示完整流程；在今日经营采用一次方案，就能生成这个会话的第一条记录。'}</p>
        </div>
        <button onClick={onGoToday}>去今日经营<ArrowRight size={14}/></button>
      </div>}
      {view.kind === 'list' && (view.stale && <div className="history-stale" role="status"><RefreshCw size={13}/>最新的经营记录暂时读不到，下面是目前读到的记录。<button onClick={onRetry}>重新读取</button></div>)}
      {view.kind === 'list' && <div className="history-list">
        {sorted.map((record, index) => {
          const actual = record.actuals;
          const fields = actualFields(record);
          const diff = actual?.revenue !== undefined ? actual.revenue - record.plan.estimatedTodayRevenue : null;
          const pct = diff !== null && record.plan.estimatedTodayRevenue ? (diff / record.plan.estimatedTodayRevenue) * 100 : null;
          const scenarioLabel = scenarios.find(item => item.id === record.scenario)?.label ?? record.plan.scenario;
          return <article className={`history-card ${actual ? 'filled' : 'pending'}`} key={record.id} style={{ animationDelay: `${index * 55}ms` }}>
            <div className="history-date">
              <span>{monthDay(record.createdAt)}</span>
              <small>{clock(record.createdAt)}</small>
            </div>
            <div className="history-body">
              <header>
                <div>
                  <h3>{strategyNames[record.plan.strategy]}</h3>
                  <span className="history-scenario">{scenarioLabel}</span>
                  {record.aiDecision && <span className="history-ai" title={record.aiDecision.reason}><Sparkles size={11}/>AI 建议 · {record.aiDecision.headline}</span>}
                </div>
                <span className={`history-status ${actual ? 'filled' : 'pending'}`}>{actual ? <><BadgeCheck size={13}/>已回填</> : <><Clock size={13}/>待回填</>}</span>
              </header>

              <div className="history-metrics">
                <div><span>方案预估</span><strong>¥{money(record.plan.estimatedTodayRevenue)}</strong></div>
                <div><span>实际销售额</span><strong>{actual ? `¥${money(actual.revenue ?? 0)}` : '—'}</strong></div>
                <div><span>偏差</span><strong className={diff === null ? '' : diff < 0 ? 'negative' : 'positive'}>{diff === null ? '—' : signedMoney(diff, money)}<small>{pct === null ? '' : `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`}</small></strong></div>
              </div>

              {actual ? <div className="history-actual">
                <p className="history-actual-line"><b>执行偏差</b>{fields.actions || fields.legacyNote || '未填写'}</p>
                <p className="history-actual-line"><b>外部因素</b>{fields.external || '未填写'}</p>
                <ul className="history-pending"><li className="history-pending-title">待核对项</li>{pendingItems(record).map(item => <li key={item}>{item}</li>)}</ul>
                <div className="history-actual-actions">
                  <button onClick={onReview}>让助手复盘<ArrowRight size={14}/></button>
                  <button onClick={() => onNextRound(record)}>按已核实结果进入下一轮<ArrowRight size={14}/></button>
                </div>
              </div> : <div className="history-pending-note">
                <p>方案已保存；回填实际销售额、报损、执行偏差和外部因素后，助手才能复盘。</p>
                <button className="primary-button" onClick={() => onBackfill(record)}><Plus size={14}/>回填经营结果</button>
              </div>}

              <details className="history-plan">
                <summary>查看采用的价格与采购量</summary>
                <div className="history-plan-tags">
                  {record.plan.pricing.map(item => <span key={item.batchId}>{item.name} {item.batchId}<b>¥{money(item.suggestedPrice)}</b></span>)}
                </div>
                <div className="history-plan-tags restock">
                  {record.plan.restock.map(item => <span key={item.productId}>{item.name}<b>{item.suggestedQuantity} 盒</b></span>)}
                </div>
                <p className="history-data-version">数据版本：{record.plan.dataVersion ?? '旧记录未记录'} · 采用时的参数和计算结果已存在这条记录里，不随当前配置变化。</p>
              </details>
              {record.actions && <details className="history-plan">
                <summary>本次行动单（采用时保存）</summary>
                <p className="history-action-summary">{record.actions.summary}</p>
                <div className="history-plan-tags">
                  {record.actions.actions.map(action => <span key={action.id}>{action.name}<b>¥{money(action.cost)}</b></span>)}
                </div>
                <p className="history-data-version">{record.actions.duplicates.length ? record.actions.duplicates.map(item => item.text).join(' ') : '同一场活动只算一次；推广、试销、次日采购三笔预算各自独立。'}</p>
              </details>}
            </div>
          </article>;
        })}
      </div>}
      <div className="history-footnote">
        <TrendingDown size={13}/>
        <span>偏差只说明结果与方案不同，不等于判断错误；先排除执行变化和外部因素，再决定下一轮怎么改。</span>
      </div>
    </div>
  );
}
