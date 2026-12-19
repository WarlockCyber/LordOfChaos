import { describe, expect, it } from 'vitest';
import { SPELL_IDS, SPELLS } from '../src/core/spells';
import { CREATURE_LIST } from '../src/core/creatures';
import { MODEL_ASSETS, UNIT_MODELS } from '../src/render/models';
import { spellPreviewColor, spellPreviewKind, spellPreviewUses3d } from '../src/render/spellPreview';

describe('spell preview mapping', () => {
  it('assigns a dedicated animation to every spell', () => {
    expect(SPELL_IDS).toHaveLength(45);
    for (const id of SPELL_IDS) {
      expect(spellPreviewKind(id), id).not.toBe('generic');
    }
  });

  it('maps special spells to their own effect animation', () => {
    expect(spellPreviewKind('magic_fire')).toBe('fire');
    expect(spellPreviewKind('gooey_blob')).toBe('blob');
    expect(spellPreviewKind('tangle_vine')).toBe('vine');
    expect(spellPreviewKind('flood')).toBe('flood');
    expect(spellPreviewKind('magic_bolt')).toBe('bolt');
    expect(spellPreviewKind('magic_lightning')).toBe('lightning');
    expect(spellPreviewKind('magic_attack')).toBe('attack');
    expect(spellPreviewKind('curse')).toBe('curse');
    expect(spellPreviewKind('subversion')).toBe('subversion');
    expect(spellPreviewKind('enchant')).toBe('enchant');
    expect(spellPreviewKind('teleport')).toBe('teleport');
    expect(spellPreviewKind('magic_eye')).toBe('eye');
    expect(spellPreviewKind('magic_shield')).toBe('shield');
  });

  it('groups summons, dragons and potions by spell category', () => {
    for (const id of SPELL_IDS) {
      const category = SPELLS[id].category;
      const kind = spellPreviewKind(id);
      if (category === 'dragon') expect(kind, id).toBe('dragon');
      if (category === 'potion') expect(kind, id).toBe('potion');
      if (category === 'summon') expect(kind, id).toBe('summon');
    }
    expect(spellPreviewKind('unknown_spell')).toBe('generic');
  });

  it('uses 3D animated models where the spell shows creatures or the wizard', () => {
    for (const id of SPELL_IDS) {
      const category = SPELLS[id].category;
      const expected =
        category === 'summon' ||
        category === 'dragon' ||
        ['attack', 'curse', 'subversion', 'teleport', 'shield'].includes(spellPreviewKind(id));
      expect(spellPreviewUses3d(id), id).toBe(expected);
    }
    expect(spellPreviewUses3d('magic_fire')).toBe(false);
    expect(spellPreviewUses3d('magic_bolt')).toBe(false);
    expect(spellPreviewUses3d('strength_potion')).toBe(false);
    expect(spellPreviewUses3d('magic_attack')).toBe(true);
    expect(spellPreviewUses3d('teleport')).toBe(true);
    expect(spellPreviewUses3d('magic_shield')).toBe(true);
  });

  it('gives every spell a hex signature colour', () => {
    for (const id of SPELL_IDS) {
      expect(spellPreviewColor(id), id).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(spellPreviewColor('unknown_spell')).toBe('#c8a8ff');
  });

  it('gives every creature a unique, lazy-or-eager model asset that exists on disk', () => {
    expect(CREATURE_LIST.length).toBe(47);
    const modelFiles = new Set(
      Object.keys(import.meta.glob('../public/models/**/*.{gltf,glb}')).map((p) => p.replace(/^.*\/public\//, '')),
    );
    const seen = new Map<string, string>();
    for (const creature of CREATURE_LIST) {
      const model = UNIT_MODELS[creature.id];
      expect(model, `model for ${creature.id}`).toBeDefined();
      const def = MODEL_ASSETS[model.asset];
      expect(def, `asset ${model.asset} for ${creature.id}`).toBeDefined();
      expect(modelFiles.has(def.file), def.file).toBe(true);
      const previous = seen.get(model.asset);
      expect(previous, `${creature.id} shares ${model.asset} with ${previous}`).toBeUndefined();
      seen.set(model.asset, creature.id);
    }
  });

  it('has a 3D model snapshot image for every unit model asset', () => {
    const snapFiles = new Set(
      Object.keys(import.meta.glob('../public/models/snaps/*.webp')).map((p) =>
        p.replace(/^.*\/snaps\/(.*)\.webp$/, '$1'),
      ),
    );
    const assets = new Set(Object.values(UNIT_MODELS).map((m) => m.asset));
    expect(assets.size).toBeGreaterThanOrEqual(48);
    for (const asset of assets) {
      expect(snapFiles.has(asset), `snapshot for ${asset}`).toBe(true);
    }
  });

  it('registers scenery models (rocks, stone wall, trees, door) that exist on disk', () => {
    const modelFiles = new Set(
      Object.keys(import.meta.glob('../public/models/**/*.{gltf,glb}')).map((p) => p.replace(/^.*\/public\//, '')),
    );
    for (const key of ['tree_a', 'tree_b', 'door_wall', 'rock_1', 'rock_2', 'rock_3']) {
      const def = MODEL_ASSETS[key];
      expect(def, key).toBeDefined();
      expect(modelFiles.has(def.file), def.file).toBe(true);
    }
  });
});
