import { randomUUID } from 'node:crypto';
import { buildCandidate, buildDecisionMessages, factNumbers, fallbackDecision, generateCandidates, unmatchedNumbers, validateDecision } from '../lib/decision.js';
import { computePlan } from '../lib/planner.js';
import type { AiDecision, DecisionResult, DemandLevel, PlanLevers, Snapshot, ToolTrace } from '../lib/types.js';

type Message = { role: 'system' | 'user'; content: string };
/** 可注入的模型调用：线上用 DeepSeek，测试用假实现。 */
export type DecisionModel = (messages: Message[], signal: AbortSignal) => Promise<string>;

async function callDeepSeek(messages: Message[], signal: AbortSignal): Promise<string> {
  if (!process.env.DEEPSEEK_API_KEY) throw new Error('模型未配置');
  const model = process.env.DEEPSEEK_MODEL || 'deepseek-flash';
  const response = await fetch(`${process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com'}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` },
    body: JSON.stringify({ model, messages, response_format: { type: 'json_object' }, temperature: 0.3, max_tokens: 900 }),
    signal,
  });
  if (!response.ok) throw new Error(`模型服务 ${response.status}`);
  const data = await response.json() as { choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('模型没有返回内容');
  return content;
}

/** 把失败原因说成店主能懂的一句话，并说明已经回退到规则建议。 */
function fallbackNote(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (message.includes('模型未配置')) return 'AI 未连接，按平衡经营规则给出建议。';
  if (error instanceof Error && error.name === 'AbortError') return 'AI 响应超时，已按平衡经营规则给出建议。';
  if (message.includes('不是合法 JSON')) return 'AI 返回的不是合法 JSON，已按平衡经营规则给出建议。';
  if (message.includes('不在候选')) return 'AI 的选择不在候选范围内，已按平衡经营规则给出建议。';
  return 'AI 暂时不可用，已按平衡经营规则给出建议。';
}

/**
 * AI 经营决策：引擎先算出全部候选，模型只在候选里选杠杆并说明理由；数字永远来自 computePlan。
 * 模型不可用、超时或选择无效时回退到默认杠杆，并用 source='rules' 标明。
 */
export async function decideDailyPlan(options: {
  snapshot: Snapshot;
  budget: number;
  demandLevel?: DemandLevel;
  goal?: string;
  callModel?: DecisionModel;
  timeoutMs?: number;
}): Promise<DecisionResult> {
  const started = Date.now();
  const candidates = generateCandidates(options.snapshot, options.budget);
  const fallbackLevers: PlanLevers = { pricing: 'balanced', bufferPct: 0.08, demandLevel: options.demandLevel ?? 'base' };
  const model = process.env.DEEPSEEK_MODEL || 'deepseek-flash';
  let decision: AiDecision | null = null;
  let source: DecisionResult['source'] = 'rules';
  let note = 'AI 未连接，按平衡经营规则给出建议。';

  try {
    if (!options.callModel && !process.env.DEEPSEEK_API_KEY) throw new Error('模型未配置');
    const prompt = buildDecisionMessages({ snapshot: options.snapshot, budget: options.budget, candidates, goal: options.goal });
    const messages: Message[] = [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 30000);
    let raw: string;
    try { raw = await (options.callModel ?? callDeepSeek)(messages, controller.signal); } finally { clearTimeout(timer); }
    let parsed: unknown;
    try { parsed = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { throw new Error('AI 返回的不是合法 JSON'); }
    const validated = validateDecision(parsed, candidates);
    if (!validated) throw new Error('AI 的选择不在候选里');
    decision = validated;
    source = 'deepseek';
    const chosen = candidates.find(candidate => candidate.id === decision!.choiceId) ?? buildCandidate(options.snapshot, options.budget, decision.levers);
    const unmatched = unmatchedNumbers([decision.headline, decision.reason, decision.watch, ...decision.actions].join(' '), factNumbers(options.snapshot, options.budget, chosen));
    if (unmatched.length) decision.warnings.push(`AI 理由里的 ${unmatched.slice(0, 3).join('、')} 在候选表里找不到，请以下方表格为准。`);
  } catch (error) {
    note = fallbackNote(error);
  }

  if (!decision) {
    const plan = computePlan(options.snapshot, fallbackLevers.pricing, options.budget, fallbackLevers.demandLevel, { bufferPct: fallbackLevers.bufferPct });
    decision = fallbackDecision(plan, fallbackLevers, note);
  }
  const elapsedMs = Date.now() - started;
  const trace: ToolTrace = {
    id: randomUUID(), name: 'choose_daily_plan', arguments: { budget: options.budget, demandLevel: options.demandLevel ?? 'base', ...(options.goal ? { goal: options.goal } : {}) },
    durationMs: elapsedMs, ok: source === 'deepseek',
    result: source === 'deepseek'
      ? { ok: true, source: options.snapshot.source, asOf: options.snapshot.asOf, data: { levers: decision.levers, choiceId: decision.choiceId, confidence: decision.confidence, considered: candidates.length, elapsedMs }, warnings: decision.warnings }
      : { ok: false, error: note, data: { levers: decision.levers, considered: candidates.length } },
  };
  return { source, model, decision, elapsedMs, trace };
}
