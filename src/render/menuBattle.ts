// Live attract-mode battle for the main menu: two AI wizards duel on a random
// 36×36 map rendered with the real 3D isometric renderer, with the fog of war
// lifted (spectator mode). When one wizard falls (or the round cap is hit) the
// backdrop fades out and a new random map starts.
import { createBattleState, generateBattleMap } from '../core/battleMap';
import { aiTakeTurn, endTurn } from '../core/state';
import type { GameState } from '../core/types';
import { ThreeRenderer } from './threeRenderer';

export type MenuBattleStatus = 'loading' | 'running' | 'fallback';

/** Zoomed in from the full-map view so the wizards read clearly behind the menu. */
const MENU_ZOOM = 1.85;
/** Pause between AI turns (ms). */
const TURN_MS = 1150;
/** Round cap so a stalled duel yields to a fresh random map. */
const MAX_ROUNDS = 22;
/** Delay after game over so the death animation can play out. */
const GAME_OVER_HOLD_MS = 1600;
const FADE_MS = 520;

export class MenuBattle {
  private renderer: ThreeRenderer | null = null;
  private state: GameState | null = null;
  private timer: number | null = null;
  private disposed = false;
  private status: MenuBattleStatus = 'loading';

  constructor(
    private host: HTMLElement,
    private onStatus?: (status: MenuBattleStatus) => void,
  ) {}

  async start(): Promise<void> {
    // The menu skirmish only needs the models currently on its map, so load
    // them on demand instead of pulling the whole model library up front.
    const renderer = new ThreeRenderer({ preloadModels: false });
    this.renderer = renderer;
    try {
      await renderer.init(this.host);
    } catch {
      if (!this.disposed) this.setStatus('fallback');
      return;
    }
    if (this.disposed) {
      renderer.destroy();
      return;
    }
    renderer.zoomBy(MENU_ZOOM);
    this.setStatus('running');
    this.newBattle();
  }

  private setStatus(status: MenuBattleStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.onStatus?.(status);
  }

  private newBattle(): void {
    if (this.disposed || !this.renderer) return;
    const seed = (Math.random() * 0x7fffffff) | 0;
    const setup = generateBattleMap(seed);
    const state = createBattleState(seed, setup);
    this.state = state;
    // A fresh camera quarter-turn view for each battle.
    this.renderer.rotateView(Math.random() < 0.5 ? 1 : -1);
    this.renderNow();
    this.schedule(TURN_MS);
  }

  private renderNow(): void {
    if (!this.renderer || !this.state) return;
    this.renderer.render(this.state, { selectedUnitId: null, spectator: true });
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private schedule(ms: number, fn?: () => void): void {
    this.clearTimer();
    this.timer = window.setTimeout(fn ?? this.step, ms);
  }

  private setFaded(faded: boolean): void {
    this.host.style.opacity = faded ? '0' : '';
  }

  private step = (): void => {
    const state = this.state;
    if (this.disposed || !state || !this.renderer) return;
    if (state.phase !== 'playing' || state.turn > MAX_ROUNDS) {
      this.finishBattle();
      return;
    }
    const actor = state.players.find((p) => p.id === state.currentPlayer);
    if (actor?.isAI) {
      aiTakeTurn(state);
    } else {
      endTurn(state);
    }
    this.renderNow();
    if (state.phase !== 'playing') {
      this.finishBattle();
      return;
    }
    this.schedule(TURN_MS + Math.random() * 350);
  };

  private finishBattle(): void {
    if (this.disposed) return;
    this.clearTimer();
    const ended = this.state?.phase === 'gameOver';
    this.schedule(ended ? GAME_OVER_HOLD_MS : 0, () => {
      if (this.disposed) return;
      this.setFaded(true);
      this.schedule(FADE_MS, () => {
        if (this.disposed) return;
        const seed = (Math.random() * 0x7fffffff) | 0;
        const setup = generateBattleMap(seed);
        const state = createBattleState(seed, setup);
        this.state = state;
        if (this.renderer) {
          this.renderer.rotateView(Math.random() < 0.5 ? 1 : -1);
          this.renderNow();
        }
        // Force a style flush so the opacity transition animates back in.
        void this.host.offsetWidth;
        this.setFaded(false);
        this.schedule(TURN_MS + 400);
      });
    });
  }

  destroy(): void {
    this.disposed = true;
    this.clearTimer();
    this.setFaded(false);
    this.renderer?.destroy();
    this.renderer = null;
    this.state = null;
  }
}
