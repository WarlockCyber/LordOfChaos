// Story campaign progress ("Северная Корна", docs/suget.md).
//
// One wizard walks through the 20 missions; completed missions, story flags
// and the XP budget live in localStorage under loc.story.v1.
import { DESIGN_XP, cloneDesign, designBudget, presetDesign, type DesignState } from './designer';
import { MISSIONS, getMission } from './missions';
import type { GameState, MissionState } from './types';

export const STORY_VERSION = 1;
export const STORY_KEY = 'loc.story.v1';

export type StoryEndingId = 'sacrifice' | 'banishment' | 'new_lord' | 'ashes';

export interface StoryEnding {
  id: StoryEndingId;
  title: string;
  text: string;
}

export const STORY_ENDINGS: Record<StoryEndingId, StoryEnding> = {
  sacrifice: {
    id: 'sacrifice',
    title: 'Жертва мага',
    text: 'Герой использует контрзаклинание, ценой собственной жизни останавливая ритуал. Северная Корна свободна, но лишена своего защитника.',
  },
  banishment: {
    id: 'banishment',
    title: 'Изгнание Хаоса',
    text: 'При поддержке всех союзников герой изгоняет Хаос, сохраняя жизнь. Король погибает, страна погружается в смуту, но получает шанс на восстановление.',
  },
  new_lord: {
    id: 'new_lord',
    title: 'Новый властелин',
    text: 'Герой принимает силу Хаоса и занимает место Ларана. Северная Корна получает нового тёмного правителя.',
  },
  ashes: {
    id: 'ashes',
    title: 'Пепел Северной Корны',
    text: 'Ритуал завершён или разрушен слишком поздно; страна уничтожена, герой выживает в руинах.',
  },
};

/** Human-readable names of story flags (fragments, decisions, allies). */
export const FRAGMENT_LABELS: Record<string, string> = {
  m01_book: 'Книга из башни гоблинов',
  m01_king_favor: 'Доверие короля',
  m02_convoy: 'Спасённый обоз',
  m03_vault: 'Печать предков из хранилища',
  m03_hid_book: 'Спрятанная книга',
  m03_show_book: 'Книга показана королю',
  m04_swamp: 'Записи болотного мага',
  m04_doubt: 'Сомнение после слов некроманта',
  m05_fair: 'Тайна ярмарки',
  m06_grave: 'Дневник придворного мага',
  m06_rite: 'Обряд над останками мага',
  m07_mercy: 'Монахи пощажены',
  m08_mine: 'Тайна шахты',
  m09_ambassador: 'Тайна посла',
  m09_heard: 'Слова посла выслушаны',
  m10_order: 'Свиток Старого Ордена',
  m10_five_parts: 'Пять частей заклинания',
  m11_village: 'Деревня спасена',
  m12_astrologer: 'Записи звездочёта',
  m12_spare: 'Звездочёт пощажён',
  m13_crypt: 'Печать из склепа',
  m13_inscription: 'Надпись на саркофаге',
  m14_rebellion: 'Мятеж подавлен',
  m14_spared: 'Мятежники отпущены',
  m15_library: 'Контрзаклинание',
  m15_copied: 'Контрзаклинание скопировано',
  m07_monastery_stealth: 'Монастырь пройден скрытно',
  m09_south_ambassador_stealth: 'Слежка прошла незамеченной',
  m15_forbidden_library_stealth: 'Библиотека пройдена без тревоги',
  m16_allies: 'Союзники среди врагов',
  m16_alliance: 'Союз со всеми фракциями',
  m16_monks: 'Союз с монахами',
  m16_alone: 'Без союзников',
  m17_escape: 'Побег от охотников',
  m18_altar: 'Алтарь ритуала разрушен',
  m18_saved: 'Горожане спасены',
  m19_palace: 'Дворец взят',
  m20_final: 'Повелитель хаоса побеждён',
  boss_phase2: 'Вторая форма Ларана',
  ending_sacrifice: 'Выбор: Жертва мага',
  ending_banishment: 'Выбор: Изгнание Хаоса',
  ending_new_lord: 'Выбор: Новый властелин',
  ending_ashes: 'Выбор: Пепел Северной Корны',
};

export interface StoryResult {
  missionId: string;
  order: number;
  title: string;
  outcome: 'won' | 'lost';
  turns: number;
  flags: string[];
}

export interface StoryState {
  version: number;
  /** Index in MISSIONS of the current mission. */
  missionIndex: number;
  completed: string[];
  failed: string[];
  flags: string[];
  results: StoryResult[];
  design: DesignState;
  startedAt: number;
  ending?: StoryEndingId;
}

export function createStory(design: DesignState = presetDesign(), now = Date.now()): StoryState {
  const d = cloneDesign(design);
  if (d.budget === undefined) d.budget = DESIGN_XP;
  return {
    version: STORY_VERSION,
    missionIndex: 0,
    completed: [],
    failed: [],
    flags: [],
    results: [],
    design: d,
    startedAt: now,
  };
}

export function currentStoryMission(s: StoryState) {
  return MISSIONS[Math.min(s.missionIndex, MISSIONS.length - 1)];
}

export function isStoryComplete(s: StoryState): boolean {
  return s.completed.length >= MISSIONS.length;
}

/** Compute the ending from the story flags collected along the way. */
export function determineEnding(flags: string[]): StoryEndingId {
  const has = (f: string): boolean => flags.includes(f);
  // The final dialogue choice in mission 20 decides the ending explicitly.
  if (has('ending_sacrifice')) return 'sacrifice';
  if (has('ending_banishment')) return 'banishment';
  if (has('ending_new_lord')) return 'new_lord';
  if (has('ending_ashes')) return 'ashes';
  const allies = [
    has('m07_mercy'),
    has('m12_astrologer'),
    has('m14_rebellion') || has('m14_spared'),
    has('m16_allies') || has('m16_alliance'),
  ].filter(Boolean).length;
  if (has('m15_library') && (has('m07_mercy') || has('m16_alliance')) && allies >= 3) return 'banishment';
  if (has('m15_library') && (has('m06_grave') || has('m06_rite') || has('m15_copied'))) return 'sacrifice';
  if (has('m20_final') && allies <= 1) return 'new_lord';
  return 'ashes';
}

export function endingFor(s: StoryState): StoryEnding | null {
  return s.ending ? STORY_ENDINGS[s.ending] : null;
}

/** Record a finished mission (win or loss), advance on victory, award XP. */
export function recordStoryMission(story: StoryState, state: GameState): { won: boolean; nextMissionId: string | null; ending?: StoryEndingId } {
  const ms: MissionState | null | undefined = state.mission;
  if (!ms) return { won: false, nextMissionId: null };
  const mission = getMission(ms.missionId);
  const won = ms.status === 'won';
  story.results.push({
    missionId: mission.id,
    order: mission.order,
    title: mission.title,
    outcome: won ? 'won' : 'lost',
    turns: state.turn,
    flags: [...ms.flags],
  });
  if (!won) {
    if (!story.failed.includes(mission.id)) story.failed.push(mission.id);
    return { won: false, nextMissionId: mission.id };
  }
  if (!story.completed.includes(mission.id)) {
    story.completed.push(mission.id);
    for (const f of ms.flags) if (!story.flags.includes(f)) story.flags.push(f);
    story.design.budget = designBudget(story.design) + mission.xp;
  }
  const nextIdx = MISSIONS.findIndex((m) => !story.completed.includes(m.id));
  if (nextIdx < 0) {
    story.missionIndex = MISSIONS.length - 1;
    story.ending = determineEnding(story.flags);
    return { won: true, nextMissionId: null, ending: story.ending };
  }
  story.missionIndex = nextIdx;
  return { won: true, nextMissionId: MISSIONS[nextIdx].id };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function serializeStory(story: StoryState): string {
  return JSON.stringify(story);
}

export function parseStory(text: string): { ok: true; story: StoryState } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Прогресс кампании повреждён.' };
  }
  if (!isRecord(raw) || raw.version !== STORY_VERSION) return { ok: false, error: 'Неподдерживаемая версия кампании.' };
  const designRaw = raw.design;
  if (!isRecord(designRaw) || !isRecord(designRaw.stats) || !Array.isArray(designRaw.spellLevels) || designRaw.spellLevels.length !== 45) {
    return { ok: false, error: 'Повреждён волшебник кампании.' };
  }
  const base = createStory(presetDesign());
  const story: StoryState = {
    ...base,
    design: {
      stats: { ...base.design.stats, ...(designRaw.stats as DesignState['stats']) },
      spellLevels: (designRaw.spellLevels as number[]).map((n) => (typeof n === 'number' ? Math.max(0, Math.min(8, Math.floor(n))) : 0)),
      budget: typeof designRaw.budget === 'number' ? Math.max(DESIGN_XP, designRaw.budget) : DESIGN_XP,
    },
    missionIndex: typeof raw.missionIndex === 'number' ? Math.max(0, Math.min(MISSIONS.length - 1, Math.floor(raw.missionIndex))) : 0,
    completed: Array.isArray(raw.completed) ? raw.completed.filter((id): id is string => typeof id === 'string' && MISSIONS.some((m) => m.id === id)) : [],
    failed: Array.isArray(raw.failed) ? raw.failed.filter((id): id is string => typeof id === 'string') : [],
    flags: Array.isArray(raw.flags) ? raw.flags.filter((f): f is string => typeof f === 'string') : [],
    results: Array.isArray(raw.results) ? (raw.results as StoryResult[]) : [],
    startedAt: typeof raw.startedAt === 'number' ? raw.startedAt : Date.now(),
    ending: typeof raw.ending === 'string' ? (raw.ending as StoryEndingId) : undefined,
  };
  return { ok: true, story };
}

export function readStory(): StoryState | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const text = localStorage.getItem(STORY_KEY);
    if (!text) return null;
    const res = parseStory(text);
    return res.ok ? res.story : null;
  } catch {
    return null;
  }
}

export function writeStory(story: StoryState): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(STORY_KEY, serializeStory(story));
    return true;
  } catch {
    return false;
  }
}

export function clearStory(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(STORY_KEY);
  } catch {
    /* ignore */
  }
}

/** Export the story progress as a JSON file (download). */
export function downloadStory(story: StoryState): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const payload = { kind: 'loc-story', story: parseStory(serializeStory(story)).ok ? story : story };
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `lords-of-chaos-story-${story.completed.length}of${MISSIONS.length}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Parse an exported story progress file (or a bare StoryState JSON). */
export function parseStoryFile(text: string): { ok: true; story: StoryState } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Файл не является корректным JSON.' };
  }
  if (isRecord(raw) && raw.kind === 'loc-story' && isRecord(raw.story)) {
    return parseStory(JSON.stringify(raw.story));
  }
  if (isRecord(raw) && isRecord(raw.state)) {
    return { ok: false, error: 'Это сохранение партии, а не прогресс кампании.' };
  }
  return parseStory(text);
}
