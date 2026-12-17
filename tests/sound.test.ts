import { describe, expect, it } from 'vitest';
import { sfx } from '../src/audio/sfx';

describe('sound engine without Web Audio', () => {
  it('is a safe no-op in a non-browser environment', () => {
    expect(() => {
      sfx.play('click');
      sfx.playSpell('magic_lightning');
      sfx.handleEvents([
        { type: 'move', unitId: 1, fromX: 0, fromY: 0, toX: 1, toY: 0, path: [{ x: 1, y: 0 }] },
        { type: 'melee', attackerId: 1, targetId: 2, hit: true, damage: 3, killed: false },
        { type: 'spell', unitId: 1, spellId: 'goblin' },
        { type: 'summon', unitId: 3, byUnitId: 1 },
        { type: 'turn', playerId: 2 },
      ]);
      sfx.startAmbient();
      sfx.stopAmbient();
      sfx.unlock();
    }).not.toThrow();
  });

  it('toggles and restores the mute flag', () => {
    const before = sfx.isMuted();
    const after = sfx.toggleMuted();
    expect(after).toBe(!before);
    expect(sfx.isMuted()).toBe(after);
    expect(sfx.toggleMuted()).toBe(before);
  });
});
