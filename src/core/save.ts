// Save / load support for a running scenario.
//
// A save is a small JSON envelope around the authoritative GameState. The
// state itself is plain data (no Map/Set/class instances), so JSON round-trip
// preserves the rules layer exactly; transient view events are dropped on
// serialisation and re-created empty on load.
//
// Storage layout (localStorage):
//   loc.autosave.v1 — written after every player action and AI turn
//   loc.save.v1     — explicit "Сохранить" slot
// Files exported from the UI use the same envelope, so import accepts both a
// downloaded file and a string from localStorage.
import { SCENARIOS, getScenario } from './scenarios';
import { getMission } from './missions';
import { MISSIONS } from './missions';
import type { GameState, TerrainId } from './types';
import { TERRAIN } from './terrain';

export const SAVE_VERSION = 1;
export const AUTOSAVE_KEY = 'loc.autosave.v1';
export const MANUAL_SAVE_KEY = 'loc.save.v1';

export interface SavePayload {
  version: number;
  savedAt: number;
  /** UI preference stored alongside the state (iso | flat). */
  viewMode?: string;
  state: GameState;
}

export interface SaveMeta {
  scenarioId: string;
  scenarioName: string;
  turn: number;
  savedAt: number;
  viewMode?: string;
  players: number;
}

export type ParseResult = { ok: true; save: SavePayload } | { ok: false; error: string };

/** Strip transient fields and clone the state into a JSON-safe object. */
export function snapshotState(state: GameState): GameState {
  const copy: GameState = {
    ...state,
    events: [],
    selectedUnitId: state.selectedUnitId ?? null,
  };
  return JSON.parse(JSON.stringify(copy)) as GameState;
}

export function makePayload(state: GameState, viewMode?: string, savedAt = Date.now()): SavePayload {
  return { version: SAVE_VERSION, savedAt, viewMode, state: snapshotState(state) };
}

export function serializeGame(state: GameState, viewMode?: string, savedAt = Date.now()): string {
  return JSON.stringify(makePayload(state, viewMode, savedAt));
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

const VALID_TERRAIN = new Set<string>(Object.keys(TERRAIN));

function validateState(raw: unknown): { ok: true; state: GameState } | { ok: false; error: string } {
  if (!isRecord(raw)) return { ok: false, error: 'Сохранение не содержит состояния игры.' };
  const scenarioId = raw.scenarioId;
  const custom = isRecord(raw.customScenario) ? raw.customScenario : null;
  const missionRaw = isRecord(raw.mission) ? raw.mission : null;
  const isMissionId = typeof scenarioId === 'string' && MISSIONS.some((m) => m.id === scenarioId);
  if (
    typeof scenarioId !== 'string' ||
    (!SCENARIOS.some((s) => s.id === scenarioId) && !custom && !isMissionId)
  ) {
    return { ok: false, error: 'Неизвестный сценарий в сохранении.' };
  }
  if (missionRaw) {
    const mid = missionRaw.missionId;
    if (typeof mid !== 'string' || !MISSIONS.some((m) => m.id === mid)) {
      return { ok: false, error: 'Неизвестная миссия в сохранении.' };
    }
    if (missionRaw.status !== 'playing' && missionRaw.status !== 'won' && missionRaw.status !== 'lost') {
      return { ok: false, error: 'Повреждённый статус миссии.' };
    }
    if (
      !Array.isArray(missionRaw.flags) ||
      !Array.isArray(missionRaw.collected) ||
      !Array.isArray(missionRaw.killedTags) ||
      !Array.isArray(missionRaw.dialogueQueue) ||
      !Array.isArray(missionRaw.seenDialogues)
    ) {
      return { ok: false, error: 'Повреждённые данные миссии.' };
    }
    if (missionRaw.alert !== undefined && !isFiniteNumber(missionRaw.alert)) {
      return { ok: false, error: 'Повреждённый уровень тревоги.' };
    }
    if (missionRaw.bonusTurnsLeft !== undefined && !isFiniteNumber(missionRaw.bonusTurnsLeft)) {
      return { ok: false, error: 'Повреждённый счётчик дополнительной цели.' };
    }
    if (missionRaw.cacheKnown !== undefined && typeof missionRaw.cacheKnown !== 'boolean') {
      return { ok: false, error: 'Повреждённые данные тайника.' };
    }
  } else if (isMissionId) {
    // Mission scenario without mission state cannot be evaluated.
    return { ok: false, error: 'В сохранении миссии нет данных миссии.' };
  }
  if (custom) {
    if (
      typeof custom.id !== 'string' ||
      !Array.isArray(custom.terrain) ||
      !custom.terrain.every((r) => typeof r === 'string') ||
      !Array.isArray(custom.startPositions) ||
      !Array.isArray(custom.portals)
    ) {
      return { ok: false, error: 'Повреждённый пользовательский сценарий.' };
    }
    if (custom.terrain.length !== raw.height || String(custom.terrain[0] ?? '').length !== raw.width) {
      return { ok: false, error: 'Размер пользовательской карты не совпадает.' };
    }
  }
  const width = raw.width;
  const height = raw.height;
  if (!isFiniteNumber(width) || !isFiniteNumber(height) || width <= 0 || height <= 0) {
    return { ok: false, error: 'Некорректный размер карты.' };
  }
  if (!Array.isArray(raw.terrain) || raw.terrain.length !== width * height) {
    return { ok: false, error: 'Карта сохранения повреждена.' };
  }
  if (!raw.terrain.every((t) => typeof t === 'string' && VALID_TERRAIN.has(t))) {
    return { ok: false, error: 'Карта содержит неизвестный террейн.' };
  }
  if (!Array.isArray(raw.units) || !Array.isArray(raw.players) || raw.players.length === 0) {
    return { ok: false, error: 'В сохранении нет игроков или юнитов.' };
  }
  for (const u of raw.units) {
    if (!isRecord(u) || !isFiniteNumber(u.id) || !isFiniteNumber(u.x) || !isFiniteNumber(u.y)) {
      return { ok: false, error: 'Повреждённые данные юнита.' };
    }
    if (!Array.isArray(u.items)) return { ok: false, error: 'Повреждённый инвентарь юнита.' };
  }
  if (!isFiniteNumber(raw.currentPlayer) || !raw.players.some((p) => isRecord(p) && p.id === raw.currentPlayer)) {
    return { ok: false, error: 'Некорректный текущий игрок.' };
  }
  if (!isFiniteNumber(raw.turn) || raw.turn < 1) return { ok: false, error: 'Некорректный номер раунда.' };
  if (raw.phase !== 'playing' && raw.phase !== 'gameOver') {
    return { ok: false, error: 'Некорректная фаза игры.' };
  }
  if (!Array.isArray(raw.log) || !Array.isArray(raw.fires) || !Array.isArray(raw.blobs)) {
    return { ok: false, error: 'Повреждённые списки состояния.' };
  }
  if (!Array.isArray(raw.droppedItems)) return { ok: false, error: 'Повреждённый список предметов.' };
  if (!isFiniteNumber(raw.seed) || !isFiniteNumber(raw.nextUnitId) || !isFiniteNumber(raw.nextItemId)) {
    return { ok: false, error: 'Повреждённые счётчики состояния.' };
  }
  if (!isFiniteNumber(raw.rngCounter)) return { ok: false, error: 'Повреждённый счётчик RNG.' };

  const state = raw as unknown as GameState;
  // Normalise optional / transient fields.
  state.events = [];
  state.mission = state.mission ?? null;
  if (state.mission && typeof state.mission.alert !== 'number') state.mission.alert = 0;
  if (state.mission && typeof state.mission.cacheKnown !== 'boolean') state.mission.cacheKnown = false;
  // Map memory did not exist in older saves: start it empty (the renderer
  // fills the currently visible area on the next draw).
  const totalCells = state.width * state.height;
  if (!Array.isArray(state.explored)) {
    state.explored = [];
  } else {
    state.explored = state.explored.map((cells) =>
      Array.isArray(cells)
        ? cells.filter((n) => isFiniteNumber(n) && n >= 0 && n < totalCells).map((n) => Math.floor(n))
        : [],
    );
  }
  state.terrain = state.terrain.map((t) => t as TerrainId);
  state.winner = state.winner ?? null;
  state.magicEye = state.magicEye ?? null;
  state.portal = state.portal ?? null;
  state.selectedUnitId = state.selectedUnitId ?? null;
  const sc =
    state.customScenario ??
    (state.mission ? { portalBase: getMission(state.mission.missionId).portalBase, portalDuration: getMission(state.mission.missionId).portalDuration } : getScenario(state.scenarioId));
  if (!isFiniteNumber(state.portalAppearTurn)) state.portalAppearTurn = sc.portalBase + 1;
  if (!isFiniteNumber(state.portalDuration)) state.portalDuration = sc.portalDuration;
  return { ok: true, state };
}

/** Parse a save envelope (file text or localStorage string). */
export function parseSave(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Файл не является корректным JSON.' };
  }
  if (!isRecord(data)) return { ok: false, error: 'Сохранение повреждено.' };
  const version = data.version;
  if (!isFiniteNumber(version)) return { ok: false, error: 'В файле нет версии сохранения.' };
  if (version > SAVE_VERSION) return { ok: false, error: 'Сохранение создано более новой версией игры.' };
  if (version !== SAVE_VERSION) return { ok: false, error: 'Неподдерживаемая версия сохранения.' };
  const checked = validateState(data.state);
  if (!checked.ok) return { ok: false, error: checked.error };
  const savedAt = isFiniteNumber(data.savedAt) ? data.savedAt : Date.now();
  const viewMode = data.viewMode === 'iso' || data.viewMode === 'flat' ? data.viewMode : undefined;
  return { ok: true, save: { version: SAVE_VERSION, savedAt, viewMode, state: checked.state } };
}

export function saveMeta(payload: SavePayload): SaveMeta {
  const st = payload.state;
  const mission = st.mission ? MISSIONS.find((m) => m.id === st.mission!.missionId) : undefined;
  const sc = st.customScenario ?? SCENARIOS.find((s) => s.id === st.scenarioId);
  return {
    scenarioId: st.scenarioId,
    scenarioName: mission ? `Миссия ${mission.order}. ${mission.title}` : sc?.name ?? st.scenarioId,
    turn: payload.state.turn,
    savedAt: payload.savedAt,
    viewMode: payload.viewMode,
    players: payload.state.players.filter((p) => !p.isAI).length,
  };
}

// --- localStorage slots ------------------------------------------------------

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

function writeSlot(key: string, payload: SavePayload): boolean {
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(key, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function readSlot(key: string): SavePayload | null {
  const store = storage();
  if (!store) return null;
  let text: string | null = null;
  try {
    text = store.getItem(key);
  } catch {
    return null;
  }
  if (!text) return null;
  const res = parseSave(text);
  return res.ok ? res.save : null;
}

export function writeAutosave(payload: SavePayload): boolean {
  return writeSlot(AUTOSAVE_KEY, payload);
}

export function readAutosave(): SavePayload | null {
  return readSlot(AUTOSAVE_KEY);
}

export function clearAutosave(): void {
  try {
    localStorage.removeItem(AUTOSAVE_KEY);
  } catch {
    /* storage unavailable */
  }
}

export function writeManualSave(payload: SavePayload): boolean {
  return writeSlot(MANUAL_SAVE_KEY, payload);
}

export function readManualSave(): SavePayload | null {
  return readSlot(MANUAL_SAVE_KEY);
}

export function clearManualSave(): void {
  try {
    localStorage.removeItem(MANUAL_SAVE_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** File name for an exported save. */
export function exportFileName(payload: SavePayload): string {
  const st = payload.state;
  return `lords-of-chaos-${st.scenarioId}-r${st.turn}.json`;
}

/** Trigger a browser download of the save as a JSON file. */
export function downloadSave(payload: SavePayload): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = exportFileName(payload);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
