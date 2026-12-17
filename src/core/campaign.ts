// Wizard campaign: one persistent wizard (stats, spellbook, XP budget) carried
// across the three scenarios. Finishing a scenario awards XP that the player
// spends in the designer before the next scenario.
//
// The campaign lives in localStorage under loc.campaign.v1 and is separate
// from the per-battle save slots in save.ts.
import {
  DESIGN_XP,
  STAT_RULES,
  cloneDesign,
  designBudget,
  presetDesign,
  type DesignState,
} from './designer';
import { SCENARIOS, getScenario } from './scenarios';
import type { GameState } from './types';

export const CAMPAIGN_VERSION = 1;
export const CAMPAIGN_KEY = 'loc.campaign.v1';

export interface CampaignResult {
  scenarioId: string;
  scenarioName: string;
  score: number;
  exited: boolean;
  turn: number;
  xpGain: number;
}

export interface CampaignState {
  version: number;
  /** The wizard carried between scenarios. */
  design: DesignState;
  completed: string[];
  results: CampaignResult[];
  /** Index into SCENARIOS of the current/next scenario. */
  currentIndex: number;
  totalScore: number;
  startedAt: number;
}

export interface ScenarioReward {
  score: number;
  exited: boolean;
  turn: number;
  xpGain: number;
}

export function createCampaign(design: DesignState = presetDesign(), now = Date.now()): CampaignState {
  const d = cloneDesign(design);
  if (d.budget === undefined) d.budget = DESIGN_XP;
  return {
    version: CAMPAIGN_VERSION,
    design: d,
    completed: [],
    results: [],
    currentIndex: 0,
    totalScore: 0,
    startedAt: now,
  };
}

export function currentScenarioId(c: CampaignState): string {
  return SCENARIOS[Math.min(c.currentIndex, SCENARIOS.length - 1)].id;
}

export function isCampaignComplete(c: CampaignState): boolean {
  return c.completed.length >= SCENARIOS.length;
}

export function nextCampaignScenario(c: CampaignState): string | null {
  for (let i = 0; i < SCENARIOS.length; i++) {
    if (!c.completed.includes(SCENARIOS[i].id)) return SCENARIOS[i].id;
  }
  return null;
}

/** XP earned for finishing a scenario: base 50 + score + 50 for exiting via the portal. */
export function scenarioReward(state: GameState): ScenarioReward {
  const p = state.players.find((pl) => pl.id === 1);
  const score = p?.score ?? 0;
  const exited = !!p?.exited;
  return {
    score,
    exited,
    turn: state.turn,
    xpGain: 50 + score + (exited ? 50 : 0),
  };
}

export interface FinishOutcome {
  reward: ScenarioReward;
  /** True when this scenario had not been completed before. */
  firstTime: boolean;
  allDone: boolean;
  nextScenarioId: string | null;
}

/** Award campaign progress for a finished scenario (mutates the campaign). */
export function finishCampaignScenario(c: CampaignState, state: GameState): FinishOutcome {
  const reward = scenarioReward(state);
  const firstTime = !c.completed.includes(state.scenarioId);
  if (firstTime) {
    c.completed.push(state.scenarioId);
    c.results.push({
      scenarioId: state.scenarioId,
      scenarioName: getScenario(state.scenarioId).name,
      score: reward.score,
      exited: reward.exited,
      turn: reward.turn,
      xpGain: reward.xpGain,
    });
    c.totalScore += reward.score;
    const budget = designBudget(c.design) + reward.xpGain;
    c.design.budget = budget;
    c.currentIndex = Math.min(SCENARIOS.length - 1, Math.max(c.currentIndex, SCENARIOS.indexOf(getScenario(state.scenarioId)) + 1));
    // Prefer the first uncompleted scenario if the player replays out of order.
    const nextIdx = SCENARIOS.findIndex((s) => !c.completed.includes(s.id));
    if (nextIdx >= 0) c.currentIndex = nextIdx;
  }
  const nextScenarioId = nextCampaignScenario(c);
  return { reward, firstTime, allDone: nextScenarioId === null, nextScenarioId };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function parseCampaign(text: string): { ok: true; campaign: CampaignState } | { ok: false; error: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Файл кампании не является корректным JSON.' };
  }
  if (!isRecord(data)) return { ok: false, error: 'Кампания повреждена.' };
  if (data.version !== CAMPAIGN_VERSION) return { ok: false, error: 'Неподдерживаемая версия кампании.' };
  const rawDesign = data.design;
  if (!isRecord(rawDesign)) return { ok: false, error: 'В кампании нет волшебника.' };
  const stats = rawDesign.stats;
  const levels = rawDesign.spellLevels;
  if (!isRecord(stats) || !Array.isArray(levels) || levels.length !== 45) {
    return { ok: false, error: 'Повреждённые характеристики волшебника.' };
  }
  const design: DesignState = { stats: {} as DesignState['stats'], spellLevels: [] };
  for (const rule of STAT_RULES) {
    const v = stats[rule.key];
    if (typeof v !== 'number' || !Number.isFinite(v)) return { ok: false, error: 'Повреждённые характеристики волшебника.' };
    design.stats[rule.key] = v;
  }
  design.spellLevels = levels.map((l) => (typeof l === 'number' && Number.isFinite(l) ? Math.max(0, Math.min(8, Math.floor(l))) : 0));
  const budget = rawDesign.budget;
  design.budget = typeof budget === 'number' && Number.isFinite(budget) ? Math.max(DESIGN_XP, budget) : DESIGN_XP;

  const validIds = new Set(SCENARIOS.map((s) => s.id));
  const completed = Array.isArray(data.completed)
    ? data.completed.filter((id): id is string => typeof id === 'string' && validIds.has(id))
    : [];
  const results: CampaignResult[] = Array.isArray(data.results)
    ? data.results
        .filter(isRecord)
        .filter((r) => typeof r.scenarioId === 'string' && validIds.has(r.scenarioId))
        .map((r) => ({
          scenarioId: String(r.scenarioId),
          scenarioName: String(r.scenarioName ?? getScenario(String(r.scenarioId)).name),
          score: typeof r.score === 'number' ? r.score : 0,
          exited: !!r.exited,
          turn: typeof r.turn === 'number' ? r.turn : 1,
          xpGain: typeof r.xpGain === 'number' ? r.xpGain : 0,
        }))
    : [];
  const currentIndex =
    typeof data.currentIndex === 'number' && data.currentIndex >= 0 && data.currentIndex < SCENARIOS.length
      ? Math.floor(data.currentIndex)
      : 0;
  const totalScore = typeof data.totalScore === 'number' && Number.isFinite(data.totalScore) ? data.totalScore : 0;
  const startedAt = typeof data.startedAt === 'number' ? data.startedAt : Date.now();
  return {
    ok: true,
    campaign: { version: CAMPAIGN_VERSION, design, completed, results, currentIndex, totalScore, startedAt },
  };
}

export function serializeCampaign(c: CampaignState): string {
  return JSON.stringify(c);
}

export function readCampaign(): CampaignState | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const text = localStorage.getItem(CAMPAIGN_KEY);
    if (!text) return null;
    const res = parseCampaign(text);
    return res.ok ? res.campaign : null;
  } catch {
    return null;
  }
}

export function writeCampaign(c: CampaignState): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(CAMPAIGN_KEY, serializeCampaign(c));
    return true;
  } catch {
    return false;
  }
}

export function clearCampaign(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(CAMPAIGN_KEY);
  } catch {
    /* storage unavailable */
  }
}
