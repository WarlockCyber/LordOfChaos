import type { GameState } from '../core/types';

export interface RenderOptions {
  selectedUnitId: number | null;
  reachable?: Map<number, { x: number; y: number; cost: number }>;
  pendingSpell?: string | null;
  /** Show unit names above visible units (held Alt key). */
  showNames?: boolean;
  /** Spectator/attract mode (menu backdrop): no fog, every unit is visible. */
  spectator?: boolean;
}

export interface CellPoint {
  x: number;
  y: number;
  /** Client coordinates (viewport pixels) for cellToClient. */
  clientX?: number;
  clientY?: number;
}

/** Common interface for map views (isometric and top-down 3D cameras). */
export interface GameView {
  init(host: HTMLElement): Promise<void>;
  render(state: GameState, opts: RenderOptions): void;
  /** Convert a pointer position (clientX/clientY) to a map cell. */
  pick(clientX: number, clientY: number): { x: number; y: number } | null;
  /** Convert a map cell to viewport client coordinates. */
  cellToClient(x: number, y: number): { x: number; y: number } | null;
  /** Optional zoom control (both 3D camera modes support it). */
  zoomBy?(factor: number): void;
  /** Optional camera rotation by quarter turns (used by the 3D view). */
  rotateView?(dir: 1 | -1): void;
  /** Current camera quarter-turn index (0 = front, 1 = right, 2 = back, 3 = left). */
  viewAngle?(): number;
  destroy(): void;
}
