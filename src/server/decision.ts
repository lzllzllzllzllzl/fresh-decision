import { randomUUID } from 'node:crypto';
import { buildCandidate, buildDecisionMessages, extractJson, factNumbers, fallbackDecision, generateCandidates, unmatchedNumbers, validateDecision } from '../lib/decision.js';
import { computePlan } from '../lib/planner.js';
import type { AiDecision, DecisionResult, DemandLevel, PlanLevers, Snapshot, ToolTrace } from '../lib/types.js';

type Message = { role: 'system' | 'user' | 'assistant'; content: string };
/** 模型的一次回复；finishReason 为 length 表示输出被 max_tokens 截断，reasoningChars 是思考段的长度。 */
export type ModelReply = { content: string; finishReason: string | null; reasoningChars?: number; completionTokens?: number };
/** 可注入的模型调用：线上用 DeepSeek，测试用假实现（直接返回正文字符串也可以）。 */
export type DecisionModel = (messages: Message[], signal: AbortSignal) => Promise<string | ModelReply>;

async function callDeepSeek(messages: Message[], signal: AbortSignal): Promise<ModelReply> {
  if (!process.env.DEEPSEEK_API_KEY) throw new Error('模型未配置');
  const model = process.env.DEEPSEEK_MODEL || 'deepseek-flash';
  const base = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '');
  // 不开 response_format=json_object：线上实测开了以后 deepseek-flash 的返回无法解析，而同一模型在普通模式下
  // 返回的 JSON 是正常的。这里靠提示词约束格式，再用 extractJson 宽松提取。
  // 输出长度给得宽：模型会先思考，思考太长时正文会被截断甚至为空。
  const response = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` },
    body: JSON.stringify({ model, messages, temperature: 0.05, max_tokens: 8000 }),
    signal,
  });
  if (!response.ok) throw new Error(`模型服务 ${response.status}`);
  const data = await response.json() as {
    choices?: { message?: { content?: unknown; reasoning_content?: unknown }; finish_reason?: string | null }[];
    usage?: { completion_tokens?: number };
  };
  const choice = data.choices?.[0];
  const content = typeof choice?.message?.content === 'string' ? choice.message.content : '';
  const reasoning = typeof choice?.message?.reasoning_content === 'string' ? choice.message.reasoning_content : '';
  return { content, finishReason: choice?.finish_reason ?? null, reasoningChars: reasoning.length, completionTokens: data.usage?.completion_tokens };
}

/** 把失败原因说成店主能懂的一句话，并说明已经回退到规则建议。 */
function fallbackNote(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (message.includes('模型未配置')) return 'AI 未连接，按平衡经营规则给出建议。';
  if (error instanceof Error && error.name === 'AbortError') return 'AI 响应超时，已按平衡经营规则给出建议。';
  if (message.includes('模型没有返回内容')) return 'AI 没有返回内容，已按平衡经营规则给出建议。';
  if (message.includes('不是合法 JSON')) return 'AI 返回的不是合法 JSON，已按平衡经营规则给出建议。';
  if (message.includes('不在候选')) return 'AI 的选择不在候选范围内，已按平衡经营规则给出建议。';
  return 'AI 暂时不可用，已按平衡经营规则给出建议。';
}

/**
 * AI 经营决策：引擎先算出全部候选，模型只在候选里选杠杆并说明理由；数字永远来自 computePlan。
 * 模型不可用、超时、格式不对或选择无效时回退到默认杠杆，并用 source='rules' 标明。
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
  let lastReply: ModelReply | null = null;
  let problem: 'json' | 'choice' | 'empty' = 'json';

  try {
    if (!options.callModel && !process.env.DEEPSEEK_API_KEY) throw new Error('模型未配置');
    const prompt = buildDecisionMessages({ snapshot: options.snapshot, budget: options.budget, candidates, goal: options.goal });
    const conversation: Message[] = [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 60000);
    try {
      // 最多两轮：第一轮没有正文、格式不对或选择无效时，带着具体问题让模型重发一次。
      for (let attempt = 0; attempt < 2; attempt++) {
        const reply = await (options.callModel ?? callDeepSeek)(conversation, controller.signal);
        lastReply = typeof reply === 'string' ? { content: reply, finishReason: null } : reply;
        if (!lastReply.content.trim()) {
          problem = 'empty';
          conversation.push({ role: 'user', content: '上一次你没有给出任何内容。不用展示推理过程，直接返回一个 JSON 对象。' });
          continue;
        }
        conversation.push({ role: 'assistant', content: lastReply.content });
        const parsed = extractJson(lastReply.content);
        if (!parsed) {
          problem = 'json';
          conversation.push({ role: 'user', content: '上一次的回复不是一个 JSON 对象。只返回一个 JSON 对象，不要解释，不要 markdown。' });
          continue;
        }
        const validated = validateDecision(parsed, candidates);
        if (!validated) {
          problem = 'choice';
          conversation.push({ role: 'user', content: '上一次的 choiceId 不在候选表里。只能从候选表的 id 里选一个，或在 levers 里给出范围内的值，并带上 headline 和 reason。只返回完整的 JSON 对象。' });
          continue;
        }
        decision = validated;
        break;
      }
    } finally { clearTimeout(timer); }
    if (!decision) throw new Error(problem === 'choice' ? 'AI 的选择不在候选里' : problem === 'empty' ? '模型没有返回内容' : 'AI 返回的不是合法 JSON');
    source = 'deepseek';
    const chosen = candidates.find(candidate => candidate.id === decision!.choiceId) ?? buildCandidate(options.snapshot, options.budget, decision.levers);
    const unmatched = unmatchedNumbers([decision.headline, decision.reason, decision.watch, ...decision.actions].join(' '), factNumbers(options.snapshot, options.budget, chosen, candidates));
    if (unmatched.length) decision.warnings.push(`AI 理由里的 ${unmatched.slice(0, 3).join('、')} 在候选表里找不到，请以下方表格为准。`);
  } catch (error) {
    note = fallbackNote(error);
  }

  if (!decision) {
    const plan = computePlan(options.snapshot, fallbackLevers.pricing, options.budget, fallbackLevers.demandLevel, { bufferPct: fallbackLevers.bufferPct });
    decision = fallbackDecision(plan, fallbackLevers, note);
  }
  // 回退时留下诊断信息：模型是否被截断、思考了多长、返回的开头是什么，方便在调用记录和日志里查原因。
  const debug = source === 'deepseek' || !lastReply ? null
    : { finishReason: lastReply.finishReason, reasoningChars: lastReply.reasoningChars ?? null, completionTokens: lastReply.completionTokens ?? null, preview: lastReply.content.slice(0, 200) };
  if (debug) console.warn(`[choose_daily_plan] 回退到规则建议：${note} ${JSON.stringify(debug)}`);
  const elapsedMs = Date.now() - started;
  const trace: ToolTrace = {
    id: randomUUID(), name: 'choose_daily_plan', arguments: { budget: options.budget, demandLevel: options.demandLevel ?? 'base', ...(options.goal ? { goal: options.goal } : {}) },
    durationMs: elapsedMs, ok: source === 'deepseek',
    result: source === 'deepseek'
      ? { ok: true, source: options.snapshot.source, asOf: options.snapshot.asOf, data: { levers: decision.levers, choiceId: decision.choiceId, confidence: decision.confidence, considered: candidates.length, elapsedMs }, warnings: decision.warnings }
      : { ok: false, error: note, data: { levers: decision.levers, considered: candidates.length }, ...(debug ? { debug } : {}) },
  };
  return { source, model, decision, elapsedMs, trace };
}
