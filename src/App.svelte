<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    createGame,
    endTurn,
    moveUnit,
    melee,
    castSpell,
    pickUp,
    useItem,
    dropItem,
    fly,
    land,
    attackTerrain,
    rangedAttack,
    aiTakeTurn,
    reachableTiles,
    mountUnit,
    dismountUnit,
    canUseCauldron,
    brewPotion,
    transmuteItem,
    inspectMission,
    activeDialogue,
    chooseDialogue,
    subdue,
    isStunned,
  } from './core/state';
  import { MISSIONS, getMission, getBriefing } from './core/missions';
  import {
    FRAGMENT_LABELS,
    STORY_ENDINGS,
    clearStory,
    createStory,
    currentStoryMission,
    isStoryComplete,
    readStory,
    recordStoryMission,
    writeStory,
    downloadStory,
    parseStoryFile,
    type StoryEnding,
    type StoryState,
  } from './core/story';
  import { ALCHEMY_RECIPES, ALCHEMY_AP, alchemyManaFor } from './core/alchemy';
  import type { GameState } from './core/types';
  import { CREATURES, hasFlag } from './core/creatures';
  import { SPELL_IDS, SPELLS, spellRange } from './core/spells';
  import { SCENARIOS } from './core/scenarios';
  import { ThreeRenderer } from './render/threeRenderer';
  import type { GameView } from './render/view';
  import { distance } from './core/map';
  import { ITEMS, treasureValue } from './core/items';
  import { combatParts, defenceParts } from './core/combat';
  import { TERRAIN } from './core/terrain';
  import { cellOf } from './core/visibility';
  import { statHelp, spellHelp, creatureHelp, type HelpEntry } from './core/designerHelp';
  import UnitPreview from './render/UnitPreview.svelte';
  import SpellPreview from './render/SpellPreview.svelte';
  import MenuBattle from './render/MenuBattle.svelte';
  import {
    presetDesign,
    designRemaining,
    STAT_RULES,
    statRaiseCost,
    raiseStat,
    lowerStat,
    canRaiseStat,
    canLowerStat,
    canRaiseSpell,
    canLowerSpell,
    raiseSpell,
    lowerSpell,
    spellRaiseCost,
    resetDesign,
    designBudget,
    type DesignState,
    type StatRule,
  } from './core/designer';
  import {
    clearCampaign,
    createCampaign,
    currentScenarioId,
    finishCampaignScenario,
    isCampaignComplete,
    nextCampaignScenario,
    readCampaign,
    writeCampaign,
    type CampaignState,
    type FinishOutcome,
  } from './core/campaign';
  import {
    EDITOR_BRUSHES,
    createEmptyMap,
    mapToText,
    scenarioFromRows,
    setCell,
    textToMap,
    validateMapRows,
  } from './core/mapEditor';
  import { sfx } from './audio/sfx';
  import {
    clearAutosave,
    downloadSave,
    makePayload,
    parseSave,
    readAutosave,
    readManualSave,
    saveMeta,
    writeAutosave,
    writeManualSave,
    type SaveMeta,
    type SavePayload,
  } from './core/save';

  let screen = $state<'menu' | 'game' | 'editor' | 'briefing'>('menu');
  let game = $state<GameState | null>(null);
  let scenarioId = $state(SCENARIOS[0].id);
  let playersCount = $state(1);
  let seed = $state(20261217);
  let selectedUnitId = $state<number | null>(null);
  let pendingSpell = $state<string | null>(null);
  // Spell whose action animation is shown in the spellbook preview.
  let spellPreviewHover = $state<string | null>(null);
  let pendingSubdue = $state(false);
  let message = $state('');
  let busy = $state(false);
  let hostEl = $state<HTMLDivElement | undefined>(undefined);
  let design = $state<DesignState>(presetDesign());
  let showDesigner = $state(false);
  // Which designer row the player clicked for help; null = modal closed.
  let designerHelp = $state<
    { kind: 'stat'; key: StatRule['key'] } | { kind: 'creature'; id: string } | { kind: 'spell'; id: string } | null
  >(null);
  // Designer spell list split: summonable creatures vs other spells.
  const creatureSpellIds = SPELL_IDS.filter((id) => {
    const category = SPELLS[id].category;
    return category === 'summon' || category === 'dragon';
  });
  const otherSpellIds = SPELL_IDS.filter((id) => {
    const category = SPELLS[id].category;
    return category !== 'summon' && category !== 'dragon';
  });
  let showCauldron = $state(false);
  let cauldronMessage = $state('');
  // Campaign runs (persisted in localStorage): same wizard across scenarios.
  let campaign = $state<CampaignState | null>(readCampaign());
  let campaignMode = $state(false);
  // Which wizard the designer panel edits: a normal scenario, the 3-scenario
  // campaign or the story campaign wizard.
  let designerTarget = $state<'scenario' | 'campaign' | 'story'>('scenario');
  let campaignOutcome = $state<FinishOutcome | null>(null);
  let campaignMsg = $state('');
  let story = $state<StoryState | null>(readStory());
  let storyMsg = $state('');
  let storyEnding = $state<StoryEnding | null>(null);
  let storyOutcome = $state<{ won: boolean; nextMissionId: string | null; ending?: string } | null>(null);
  let briefingMissionId = $state<string | null>(null);
  // Map editor.
  let editorRows = $state<string[]>(createEmptyMap('g'));
  let editorBrush = $state('g');
  let editorText = $state('');
  let editorMessage = $state('');
  let editorCanvas = $state<HTMLCanvasElement | undefined>(undefined);
  let customScenario = $state<ReturnType<typeof scenarioFromRows> | null>(null);
  // The design edited in the menu: campaign wizard while campaign mode is on.
  let activeDesign = $derived(
    designerTarget === 'story' && story
      ? story.design
      : designerTarget === 'campaign' && campaign
        ? campaign.design
        : design,
  );
  let designerHelpEntry = $derived.by<HelpEntry | null>(() => {
    if (!designerHelp) return null;
    if (designerHelp.kind === 'stat') {
      return statHelp(designerHelp.key, activeDesign.stats[designerHelp.key]);
    }
    const idx = SPELL_IDS.indexOf(designerHelp.id);
    const level = idx >= 0 ? (activeDesign.spellLevels[idx] ?? 0) : 0;
    if (designerHelp.kind === 'creature') return creatureHelp(designerHelp.id, level);
    return spellHelp(designerHelp.id, level);
  });
  let designerTargetLabel = $derived(
    designerTarget === 'story'
      ? 'сюжетная кампания'
      : designerTarget === 'campaign'
        ? 'кампания'
        : 'сценарий',
  );
  let missionProgress = $derived(game && game.mission ? inspectMission(game) : null);
  let dialogue = $derived(game && game.mission ? activeDialogue(game) : null);
  let storyMission = $derived(story ? currentStoryMission(story) : null);
  let briefingMission = $derived(briefingMissionId ? MISSIONS.find((m) => m.id === briefingMissionId) ?? null : null);
  let briefing = $derived(briefingMissionId ? getBriefing(briefingMissionId) : null);
  let campaignNextName = $derived.by(() => {
    if (!campaign) return '';
    const id = nextCampaignScenario(campaign) ?? currentScenarioId(campaign);
    return SCENARIOS.find((sc) => sc.id === id)?.name ?? '';
  });
  // Floating embers for the menu background (deterministic pseudo-random).
  const embers = Array.from({ length: 34 }, (_, i) => {
    const h = (n: number): number => {
      const v = Math.sin(i * 127.1 + n * 311.7) * 43758.5453;
      return v - Math.floor(v);
    };
    return {
      left: +(h(1) * 100).toFixed(1),
      size: +(2 + h(2) * 5).toFixed(1),
      delay: +(h(3) * 12).toFixed(1),
      duration: +(9 + h(4) * 12).toFixed(1),
      drift: +((h(5) - 0.5) * 160).toFixed(0),
    };
  });
  let viewMode = $state<'iso' | 'flat'>('iso');
  let altDown = $state(false);
  let muted = $state(sfx.isMuted());
  let autosaveInfo = $state<SaveMeta | null>(null);
  let manualInfo = $state<SaveMeta | null>(null);
  let saveMessage = $state('');
  let fileInput = $state<HTMLInputElement | undefined>(undefined);
  let renderKey = $state(0);
  // Incremented whenever a different game is started or loaded so a pending
  // AI timer from the previous game cannot fire into the new one.
  let gameToken = 0;

  let scenario = $derived(SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0]);
  let currentPlayer = $derived(game ? game.players.find((p) => p.id === game!.currentPlayer) : undefined);
  let selectedUnit = $derived(
    game && selectedUnitId !== null ? game.units.find((u) => u.id === selectedUnitId) ?? null : null,
  );
  let isHumanTurn = $derived(!!currentPlayer && !currentPlayer.isAI && !busy);
  // Units the current player controls (wizard + summoned creatures), shown in
  // the sidebar roster so they can be selected without clicking the map.
  let allies = $derived(
    game
      ? game.units
          .filter((u) => u.alive && u.owner === game!.currentPlayer)
          .slice()
          .sort((a, b) => (a.kind === b.kind ? a.id - b.id : a.kind === 'wizard' ? -1 : 1))
      : [],
  );
  let combatInfo = $derived(selectedUnit ? combatParts(selectedUnit) : null);
  let defenceInfo = $derived(selectedUnit ? defenceParts(selectedUnit) : null);
  let carriedTreasure = $derived(selectedUnit ? treasureValue(selectedUnit.items) : 0);
  let selectedOnCauldron = $derived(
    !!game && !!selectedUnit && canUseCauldron(game, selectedUnit.id),
  );
  let mountCandidate = $derived.by(() => {
    if (!game || !selectedUnit) return null;
    if (!isHumanTurn || selectedUnit.riding != null || selectedUnit.flying) return null;
    if (!hasFlag(selectedUnit.flags, 'ride')) return null;
    return (
      allies.find(
        (a) =>
          a.id !== selectedUnit!.id &&
          hasFlag(a.flags, 'mount') &&
          a.riderId == null &&
          distance(game!.width, game!.height, selectedUnit!.x, selectedUnit!.y, a.x, a.y) < 4,
      ) ?? null
    );
  });
  let mySpells = $derived.by(() => {
    const u = selectedUnit;
    if (!game || !u || u.kind !== 'wizard' || !u.spellLevels) return [];
    return SPELL_IDS.map((id, index) => ({ id, index, def: SPELLS[id], level: u.spellLevels![index] ?? 0 })).filter(
      (s) => s.level > 0,
    );
  });

  // Previewed spell: hovered row, else the armed spell, else the first known one.
  let spellPreviewId = $derived.by(() => {
    if (mySpells.length === 0) return null;
    if (spellPreviewHover && mySpells.some((s) => s.id === spellPreviewHover)) return spellPreviewHover;
    if (pendingSpell && mySpells.some((s) => s.id === pendingSpell)) return pendingSpell;
    return mySpells[0].id;
  });

  let cauldronPotions = $derived(mySpells.filter((sp) => sp.def.category === 'potion'));
  let cauldronTreasures = $derived.by(() => {
    if (!selectedUnit) return [];
    const out: { index: number; defId: string; name: string; mana: number }[] = [];
    selectedUnit.items.forEach((it, index) => {
      const mana = alchemyManaFor(it.defId);
      if (mana > 0) out.push({ index, defId: it.defId, name: itemName(it.defId), mana });
    });
    return out;
  });

  let renderer: GameView | null = null;

  refreshSaveInfo();
  if (typeof window !== 'undefined') {
    (window as unknown as { __locSfx?: typeof sfx }).__locSfx = sfx;
  }

  $effect(() => {
    const key = renderKey;
    void key;
    if (screen !== 'game' || !hostEl) return;
    if (renderer) return;
    // Both view modes are 3D: isometric camera or a straight top-down camera.
    const r: GameView = viewMode === 'iso' ? new ThreeRenderer() : new ThreeRenderer({ topDown: true });
    renderer = r;
    r.init(hostEl).then(() => {
      (window as unknown as { __locRenderer?: GameView }).__locRenderer = r;
      draw();
    });
  });

  // Menu ambience: starts after the first user gesture (audio unlock),
  // stops as soon as the game screen takes over.
  $effect(() => {
    if (screen === 'menu') sfx.startAmbient();
    else sfx.stopAmbient();
    return () => sfx.stopAmbient();
  });

  // Redraw the map editor canvas whenever the map or brush changes.
  $effect(() => {
    if (screen !== 'editor' || !editorCanvas) return;
    void editorRows;
    void editorBrush;
    editorDraw();
  });

  onDestroy(() => {
    renderer?.destroy();
    renderer = null;
    (window as unknown as { __locRenderer?: GameView }).__locRenderer = undefined;
  });

  function draw(): void {
    if (!renderer || !game) return;
    // The renderer clears state.events after consuming them; the audio cue
    // reads a copy first so both stay in sync on the same batch.
    if (game.events.length > 0) sfx.handleEvents(game.events.slice());
    const sel = selectedUnit;
    const canControl = !!currentPlayer && !currentPlayer.isAI;
    const reach =
      sel && sel.alive && sel.owner === game.currentPlayer && canControl
        ? reachableTiles(game, sel)
        : undefined;
    renderer.render(game, {
      selectedUnitId: selectedUnitId,
      reachable: reach,
      pendingSpell: pendingSpell,
      showNames: altDown,
    });
  }

  function setAltDown(value: boolean): void {
    if (altDown === value) return;
    altDown = value;
    if (screen === 'game') draw();
  }

  function cycleAlly(dir: 1 | -1): void {
    if (!game || allies.length === 0) return;
    const idx = allies.findIndex((a) => a.id === selectedUnitId);
    const next = allies[(idx + dir + allies.length) % allies.length];
    selectAlly(next.id);
  }

  function onSpellRowHover(e: Event): void {
    const row = (e.target as HTMLElement | null)?.closest('.spell-row');
    const id = row?.getAttribute('data-spell');
    if (id) spellPreviewHover = id;
  }

  function onWindowKeyDown(e: KeyboardEvent): void {
    sfx.unlock();
    if (e.key === 'Alt') {
      e.preventDefault();
      setAltDown(true);
      return;
    }
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (screen === 'menu' && designerHelp && e.key === 'Escape') {
      e.preventDefault();
      designerHelp = null;
      return;
    }
    if (screen === 'briefing') {
      if (e.key === 'Enter') {
        e.preventDefault();
        launchStoryMission();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        cancelBriefing();
      }
      return;
    }
    if (screen !== 'game' || !game) return;
    if (dialogue) {
      if (e.key >= '1' && e.key <= '9') {
        const idx = Number(e.key) - 1;
        if (idx < dialogue.choices.length) {
          e.preventDefault();
          onDialogueChoice(idx);
        }
      }
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      if (viewMode === 'iso' && renderer?.rotateView) {
        renderer.rotateView(e.shiftKey ? -1 : 1);
        sfx.play('click');
      } else {
        cycleAlly(e.shiftKey ? -1 : 1);
      }
    } else if (e.key === 'q' || e.key === 'Q' || e.key === 'й' || e.key === 'Й') {
      cycleAlly(-1);
    } else if (e.key === 'e' || e.key === 'E' || e.key === 'у' || e.key === 'У') {
      cycleAlly(1);
    } else if (e.key === 'Enter' && isHumanTurn) {
      e.preventDefault();
      onEndTurn();
    } else if (e.key === 'Escape' && showCauldron) {
      closeCauldron();
    } else if (e.key === 'Escape' && pendingSubdue) {
      pendingSubdue = false;
      message = '';
      draw();
    } else if (e.key === 'Escape' && pendingSpell) {
      pendingSpell = null;
      message = '';
      draw();
    } else if (e.key === 'v' || e.key === 'V' || e.key === 'и' || e.key === 'И') {
      toggleViewMode();
    } else if (e.key >= '1' && e.key <= '9') {
      const idx = Number(e.key) - 1;
      if (allies[idx]) selectAlly(allies[idx].id);
    }
  }

  function onWindowKeyUp(e: KeyboardEvent): void {
    if (e.key === 'Alt' || !e.altKey) setAltDown(false);
  }

  function defaultSelected(s: GameState): number | null {
    const p = s.players.find((pl) => pl.id === s.currentPlayer);
    if (!p) return null;
    if (p.wizardId !== null) {
      const w = s.units.find((u) => u.id === p.wizardId && u.alive);
      if (w) return w.id;
    }
    const any = s.units.find((u) => u.alive && u.owner === p.id);
    return any ? any.id : null;
  }

  function refreshSaveInfo(): void {
    const auto = readAutosave();
    autosaveInfo = auto ? saveMeta(auto) : null;
    const manual = readManualSave();
    manualInfo = manual ? saveMeta(manual) : null;
  }

  /** Write the running game into the autosave slot (skipped once finished). */
  function persistAuto(): void {
    if (!game) return;
    if (game.phase !== 'playing') {
      clearAutosave();
      autosaveInfo = null;
      return;
    }
    const payload = makePayload(game, viewMode);
    if (writeAutosave(payload)) autosaveInfo = saveMeta(payload);
  }

  function onBeforeUnload(): void {
    if (screen === 'game' && game && game.phase === 'playing') persistAuto();
  }

  function formatSaveTime(ts: number): string {
    try {
      return new Date(ts).toLocaleString('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }

  /** Replace the current game with a decoded save and rebuild the renderer. */
  function applySave(payload: SavePayload): void {
    const s = payload.state;
    game = s;
    scenarioId = s.scenarioId;
    seed = s.seed;
    playersCount = Math.max(1, s.players.filter((p) => !p.isAI).length);
    selectedUnitId = defaultSelected(s);
    pendingSpell = null;
    pendingSubdue = false;
    message = '';
    saveMessage = '';
    busy = false;
    gameToken += 1;
    const targetMode = payload.viewMode === 'flat' ? 'flat' : 'iso';
    if (targetMode !== viewMode) viewMode = targetMode;
    if (screen === 'game') {
      renderer?.destroy();
      renderer = null;
      (window as unknown as { __locRenderer?: GameView }).__locRenderer = undefined;
      renderKey += 1;
    } else {
      screen = 'game';
    }
    refreshSaveInfo();
  }

  function continueAutosave(): void {
    const payload = readAutosave();
    if (!payload) {
      autosaveInfo = null;
      saveMessage = 'Автосохранение не найдено.';
      sfx.play('error');
      return;
    }
    sfx.unlock();
    sfx.play('click');
    applySave(payload);
  }

  function loadManualSave(): void {
    const payload = readManualSave();
    if (!payload) {
      manualInfo = null;
      saveMessage = 'Ручное сохранение не найдено.';
      sfx.play('error');
      return;
    }
    sfx.unlock();
    sfx.play('click');
    applySave(payload);
  }

  function saveManual(): void {
    if (!game) return;
    const payload = makePayload(game, viewMode);
    if (writeManualSave(payload)) {
      manualInfo = saveMeta(payload);
      saveMessage = `Сохранено: раунд ${game.turn}, ${formatSaveTime(payload.savedAt)}.`;
      sfx.play('save');
    } else {
      saveMessage = 'Не удалось сохранить: хранилище браузера недоступно.';
      sfx.play('error');
    }
  }

  function exportSave(): void {
    if (!game) return;
    const payload = makePayload(game, viewMode);
    downloadSave(payload);
    saveMessage = 'Файл сохранения скачан.';
    sfx.play('save');
  }

  function importClick(): void {
    saveMessage = '';
    fileInput?.click();
  }

  function onImportFile(e: Event): void {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      input.value = '';
      const text = String(reader.result ?? '');
      const res = parseSave(text);
      if (!res.ok) {
        // Maybe it is an exported story campaign progress file.
        const storyRes = parseStoryFile(text);
        if (storyRes.ok) {
          story = storyRes.story;
          storyMsg = 'Прогресс сюжетной кампании загружен из файла.';
          storyOutcome = null;
          storyEnding = story.ending ? STORY_ENDINGS[story.ending] : null;
          writeStory(story);
          sfx.unlock();
          sfx.play('pickup');
          return;
        }
        saveMessage = res.error;
        sfx.play('error');
        return;
      }
      sfx.unlock();
      sfx.play('pickup');
      applySave(res.save);
    };
    reader.onerror = () => {
      input.value = '';
      saveMessage = 'Не удалось прочитать файл.';
      sfx.play('error');
    };
    reader.readAsText(file);
  }

  function toggleSound(): void {
    sfx.unlock();
    muted = sfx.toggleMuted();
    if (!muted) sfx.play('click');
  }

  function beginGame(s: GameState): void {
    sfx.unlock();
    sfx.play('click');
    game = s;
    selectedUnitId = defaultSelected(s);
    pendingSpell = null;
    message = '';
    saveMessage = '';
    busy = false;
    altDown = false;
    showCauldron = false;
    cauldronMessage = '';
    campaignOutcome = null;
    gameToken += 1;
    screen = 'game';
    persistAuto();
    // renderer may still be null until effect runs; draw() will be called after init.
  }

  function startGame(): void {
    const count = Math.min(playersCount, scenario.maxPlayers);
    if (!campaignMode) designerTarget = 'scenario';
    const useDesign = campaignMode && campaign ? campaign.design : design;
    const s = createGame(scenario.id, seed, { players: count, design: useDesign });
    if (campaignMode && campaign) writeCampaign(campaign);
    beginGame(s);
  }

  function persistCampaign(): void {
    if (campaign) writeCampaign(campaign);
  }

  function designEdit(fn: () => void): void {
    fn();
    if (designerTarget === 'story' && story) writeStory(story);
    else if (designerTarget === 'campaign' && campaign) persistCampaign();
  }

  function startNewCampaign(): void {
    campaign = createCampaign(presetDesign());
    campaignMode = true;
    designerTarget = 'campaign';
    campaignMsg = '';
    scenarioId = currentScenarioId(campaign);
    playersCount = 1;
    writeCampaign(campaign);
    continueCampaign();
  }

  function continueCampaign(): void {
    if (!campaign) return;
    campaignMode = true;
    designerTarget = 'campaign';
    const nextId = nextCampaignScenario(campaign) ?? currentScenarioId(campaign);
    scenarioId = nextId;
    const idx = SCENARIOS.findIndex((sc) => sc.id === nextId);
    if (idx >= 0) campaign.currentIndex = idx;
    playersCount = 1;
    writeCampaign(campaign);
    const sc = SCENARIOS.find((s) => s.id === nextId) ?? SCENARIOS[0];
    const s = createGame(sc.id, seed, { players: 1, design: campaign.design });
    beginGame(s);
  }

  function resetCampaign(): void {
    clearCampaign();
    campaign = null;
    campaignMode = false;
    campaignOutcome = null;
    campaignMsg = 'Кампания сброшена.';
  }

  function claimCampaign(): void {
    if (!game || !campaign || campaignOutcome) return;
    campaignOutcome = finishCampaignScenario(campaign, game);
    writeCampaign(campaign);
    sfx.play('victory');
  }

  function startNewStory(): void {
    designerTarget = 'story';
    story = createStory(presetDesign());
    storyMsg = '';
    storyEnding = null;
    storyOutcome = null;
    writeStory(story);
    startStoryMission(currentStoryMission(story).id);
  }

  function continueStory(): void {
    if (!story) return;
    designerTarget = 'story';
    startStoryMission(currentStoryMission(story).id);
  }

  function resetStory(): void {
    clearStory();
    story = null;
    storyMsg = '';
    storyEnding = null;
    storyOutcome = null;
    storyMsg = 'Сюжетная кампания сброшена.';
  }

  /** Show the pre-mission briefing (king's instructions + mission description). */
  function startStoryMission(id: string): void {
    if (!story) return;
    const idx = MISSIONS.findIndex((m) => m.id === id);
    if (idx >= 0) story.missionIndex = idx;
    writeStory(story);
    storyOutcome = null;
    storyEnding = null;
    briefingMissionId = id;
    // Leave the current battle screen; a fresh renderer is created on launch.
    renderer?.destroy();
    renderer = null;
    (window as unknown as { __locRenderer?: GameView }).__locRenderer = undefined;
    game = null;
    busy = false;
    altDown = false;
    showCauldron = false;
    gameToken += 1;
    screen = 'briefing';
    sfx.play('click');
  }

  /** Actually start the mission after the briefing screen. */
  function launchStoryMission(): void {
    if (!story || !briefingMissionId) return;
    const id = briefingMissionId;
    const idx = Math.max(0, MISSIONS.findIndex((m) => m.id === id));
    const s = createGame(id, seed + idx * 7919, { players: 1, design: story.design, missionId: id });
    briefingMissionId = null;
    beginGame(s);
  }

  function cancelBriefing(): void {
    briefingMissionId = null;
    backToMenu();
  }

  function claimStoryOutcome(): void {
    if (!story || !game || !game.mission || storyOutcome) return;
    const res = recordStoryMission(story, game);
    storyOutcome = { won: res.won, nextMissionId: res.nextMissionId, ending: res.ending };
    if (res.ending) storyEnding = STORY_ENDINGS[res.ending];
    writeStory(story);
    sfx.play(res.won ? 'victory' : 'error');
  }

  function startNextCampaignScenario(): void {
    if (!campaign || !campaignOutcome?.nextScenarioId) {
      backToMenu();
      return;
    }
    scenarioId = campaignOutcome.nextScenarioId;
    continueCampaign();
  }

  function toggleViewMode(): void {
    viewMode = viewMode === 'iso' ? 'flat' : 'iso';
    if (screen === 'game') {
      renderer?.destroy();
      renderer = null;
      (window as unknown as { __locRenderer?: GameView }).__locRenderer = undefined;
      renderKey += 1;
      sfx.play('click');
    }
  }

  function onMountAlly(): void {
    if (!game || !selectedUnit || !mountCandidate || !isHumanTurn) return;
    const res = mountUnit(game, selectedUnit.id, mountCandidate.id);
    message = res.ok ? '' : res.message ?? '';
    sfx.play(res.ok ? 'move' : 'error');
    afterAction();
  }

  function onDismount(): void {
    if (!game || !selectedUnit || !isHumanTurn) return;
    const res = dismountUnit(game, selectedUnit.id);
    message = res.ok ? '' : res.message ?? '';
    sfx.play(res.ok ? 'move' : 'error');
    afterAction();
  }

  // --- Map editor ----------------------------------------------------------
  function openEditor(): void {
    editorText = mapToText(editorRows);
    editorMessage = '';
    screen = 'editor';
  }

  function editorDraw(): void {
    const canvas = editorCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const cell = canvas.width / 36;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < 36; y++) {
      for (let x = 0; x < 36; x++) {
        const ch = editorRows[y]?.[x] ?? 'g';
        const brush = EDITOR_BRUSHES.find((b) => b.char === ch);
        const color = brush ? TERRAIN[brush.id].color : 0x555555;
        ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
        ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 36; i++) {
      ctx.beginPath();
      ctx.moveTo(i * cell, 0);
      ctx.lineTo(i * cell, canvas.height);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * cell);
      ctx.lineTo(canvas.width, i * cell);
      ctx.stroke();
    }
  }

  function onEditorClick(e: MouseEvent): void {
    const canvas = editorCanvas;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * 36);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * 36);
    if (x < 0 || y < 0 || x >= 36 || y >= 36) return;
    editorRows = setCell(editorRows, x, y, e.shiftKey ? 'g' : editorBrush);
    editorMessage = '';
  }

  function onEditorContext(e: MouseEvent): void {
    const canvas = editorCanvas;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * 36);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * 36);
    if (x < 0 || y < 0 || x >= 36 || y >= 36) return;
    editorRows = setCell(editorRows, x, y, 'g');
  }

  function editorImport(): void {
    const res = textToMap(editorText);
    if (!res.ok) {
      editorMessage = res.error;
      return;
    }
    editorRows = res.rows;
    editorMessage = 'Карта загружена из текста.';
  }

  function editorExport(): void {
    editorText = mapToText(editorRows);
    editorMessage = 'Текст карты обновлён — его можно скопировать.';
  }

  function editorFill(): void {
    editorRows = createEmptyMap(editorBrush);
    editorMessage = 'Карта залита выбранным террейном.';
  }

  function editorPlay(): void {
    const checked = validateMapRows(editorRows);
    if (!checked.ok) {
      editorMessage = checked.error;
      return;
    }
    scenarioFromRows(editorRows, 'Своя карта');
    customScenario = scenarioFromRows(editorRows, 'Своя карта');
    const sc = customScenario;
    const count = Math.min(playersCount, sc.maxPlayers);
    const s = createGame('custom', seed, {
      players: count,
      ai: true,
      design: campaignMode && campaign ? campaign.design : design,
      customScenario: sc,
    });
    beginGame(s);
  }

  function backToMenu(): void {
    screen = 'menu';
    renderer?.destroy();
    renderer = null;
    (window as unknown as { __locRenderer?: GameView }).__locRenderer = undefined;
    game = null;
    gameToken += 1;
    busy = false;
    altDown = false;
    showCauldron = false;
    cauldronMessage = '';
    saveMessage = '';
    refreshSaveInfo();
    screen = 'menu';
  }

  function afterAction(): void {
    draw();
    if (!game) return;
    if (game.phase === 'gameOver') {
      sfx.play('victory');
      persistAuto();
      return;
    }
    persistAuto();
    const cur = game.players.find((p) => p.id === game!.currentPlayer);
    if (game.phase === 'playing' && cur?.isAI) scheduleAI();
  }

  function scheduleAI(): void {
    if (busy || !game) return;
    busy = true;
    pendingSpell = null;
    const token = gameToken;
    setTimeout(() => {
      if (token !== gameToken || !game) return;
      if (game.phase === 'playing') aiTakeTurn(game);
      if (token !== gameToken || !game) return;
      busy = false;
      const cur = game.players.find((p) => p.id === game!.currentPlayer);
      if (game.phase === 'playing' && cur?.isAI) {
        draw();
        persistAuto();
        scheduleAI();
        return;
      }
      selectedUnitId = defaultSelected(game);
      draw();
      if (game.phase === 'gameOver') sfx.play('victory');
      persistAuto();
    }, 350);
  }

  function onEndTurn(): void {
    if (!game || !isHumanTurn) return;
    sfx.play('click');
    endTurn(game);
    pendingSpell = null;
    const cur = game.players.find((p) => p.id === game!.currentPlayer);
    if (game.phase !== 'playing') {
      draw();
      if (game.phase === 'gameOver') sfx.play('victory');
      persistAuto();
      return;
    }
    if (cur && !cur.isAI) selectedUnitId = defaultSelected(game);
    draw();
    persistAuto();
    if (cur?.isAI) scheduleAI();
  }

  function handleTileClick(tx: number, ty: number): void {
    if (!game || !isHumanTurn) return;
    const sel = selectedUnit;
    if (pendingSubdue && sel) {
      const victim = game.units.find((u) => u.alive && u.x === tx && u.y === ty);
      if (victim && victim.owner !== game.currentPlayer) {
        const res = subdue(game, sel.id, victim.id);
        if (res.ok) {
          pendingSubdue = false;
          message = '';
          sfx.play('hit');
          afterAction();
        } else {
          message = res.message ?? 'Не удалось оглушить.';
          sfx.play('error');
          draw();
        }
        return;
      }
      pendingSubdue = false;
      message = '';
      draw();
      return;
    }
    if (pendingSpell && sel && sel.kind === 'wizard') {
      const res = castSpell(game, sel.id, pendingSpell, tx, ty);
      if (res.ok) {
        pendingSpell = null;
        message = '';
        afterAction();
      } else {
        message = res.message ?? 'Не удалось применить заклинание.';
        sfx.play('error');
        draw();
      }
      return;
    }
    const target = game.units.find((u) => u.alive && u.x === tx && u.y === ty);
    if (target && target.owner === game.currentPlayer) {
      selectedUnitId = target.id;
      message = '';
      draw();
      return;
    }
    if (!sel || !sel.alive || sel.owner !== game.currentPlayer) return;
    if (target && target.owner !== game.currentPlayer) {
      const D = distance(game.width, game.height, sel.x, sel.y, target.x, target.y);
      if (D < 4) {
        const res = melee(game, sel.id, target.id);
        message = res.ok ? '' : res.message ?? '';
        afterAction();
        return;
      }
      const rr = rangedAttack(game, sel.id, target.id);
      if (rr.ok) {
        message = '';
        afterAction();
        return;
      }
      message = rr.message ?? '';
      sfx.play('error');
      draw();
      return;
    }
    // Movement.
    const res = moveUnit(game, sel.id, tx, ty);
    if (res.ok) {
      message = '';
      afterAction();
      return;
    }
    // Try smashing adjacent terrain.
    if (distance(game.width, game.height, sel.x, sel.y, tx, ty) < 4) {
      const def = TERRAIN[cellOf(game, tx, ty)];
      if (def.moveCost === 255) {
        const r2 = attackTerrain(game, sel.id, tx, ty);
        message = r2.ok ? '' : r2.message ?? '';
        if (!r2.ok) sfx.play('error');
        afterAction();
        return;
      }
    }
    message = res.message ?? '';
    sfx.play('error');
    draw();
  }

  function onCanvasClick(e: MouseEvent): void {
    if (!game || !renderer) return;
    const cell = renderer.pick(e.clientX, e.clientY);
    if (!cell) return;
    if (cell.x < 0 || cell.y < 0 || cell.x >= game.width || cell.y >= game.height) return;
    handleTileClick(cell.x, cell.y);
  }

  function spellNeedsTarget(id: string): boolean {
    const sp = SPELLS[id];
    if (!sp) return false;
    if (sp.category === 'area') return true;
    if (sp.category === 'other' && id !== 'magic_shield') return true;
    return false;
  }

  function chooseSpell(id: string): void {
    if (!game || !selectedUnit || selectedUnit.kind !== 'wizard' || !isHumanTurn) return;
    const idx = SPELL_IDS.indexOf(id);
    const level = selectedUnit.spellLevels?.[idx] ?? 0;
    if (level < 1) return;
    const sp = SPELLS[id];
    const cost = sp.manaBase * (level + 1);
    if (selectedUnit.ap < 8) {
      message = 'Не хватает AP (нужно 8).';
      sfx.play('error');
      return;
    }
    if ((selectedUnit.mana ?? 0) < cost) {
      message = `Не хватает маны (нужно ${cost}).`;
      sfx.play('error');
      return;
    }
    if (!spellNeedsTarget(id)) {
      const res = castSpell(game, selectedUnit.id, id);
      message = res.ok ? '' : res.message ?? '';
      if (res.ok) {
        pendingSpell = null;
        afterAction();
      } else {
        sfx.play('error');
        draw();
      }
      return;
    }
    pendingSpell = pendingSpell === id ? null : id;
    message = pendingSpell ? `Цель для «${sp.name}» (радиус ${spellRange(sp, level)}).` : '';
    sfx.play('click');
    draw();
  }

  function onPickUp(): void {
    if (!game || !selectedUnit || !isHumanTurn) return;
    const res = pickUp(game, selectedUnit.id);
    message = res.ok ? '' : res.message ?? '';
    sfx.play(res.ok ? 'pickup' : 'error');
    afterAction();
  }
  function onUseItem(i: number): void {
    if (!game || !selectedUnit || !isHumanTurn) return;
    const res = useItem(game, selectedUnit.id, i);
    message = res.ok ? '' : res.message ?? '';
    sfx.play(res.ok ? 'item' : 'error');
    afterAction();
  }
  function onDropItem(i: number): void {
    if (!game || !selectedUnit || !isHumanTurn) return;
    const res = dropItem(game, selectedUnit.id, i);
    message = res.ok ? '' : res.message ?? '';
    sfx.play(res.ok ? 'item' : 'error');
    afterAction();
  }
  function onFly(): void {
    if (!game || !selectedUnit || !isHumanTurn) return;
    const res = selectedUnit.flying ? land(game, selectedUnit.id) : fly(game, selectedUnit.id);
    message = res.ok ? '' : res.message ?? '';
    sfx.play(res.ok ? 'move' : 'error');
    afterAction();
  }

  function itemName(defId: string): string {
    return ITEMS[defId]?.name ?? defId;
  }

  function openCauldron(): void {
    if (!game || !selectedUnit || !isHumanTurn || !selectedOnCauldron) return;
    cauldronMessage = '';
    showCauldron = true;
    sfx.play('click');
  }

  function closeCauldron(): void {
    showCauldron = false;
    cauldronMessage = '';
  }

  function onBrew(spellId: string): void {
    if (!game || !selectedUnit || !isHumanTurn) return;
    const res = brewPotion(game, selectedUnit.id, spellId);
    if (res.ok) {
      cauldronMessage = `Зелье сварено: ${SPELLS[spellId]?.name ?? spellId}.`;
      sfx.play('item');
      afterAction();
    } else {
      cauldronMessage = res.message ?? 'Не удалось сварить зелье.';
      sfx.play('error');
    }
  }

  function onTransmute(index: number): void {
    if (!game || !selectedUnit || !isHumanTurn) return;
    const res = transmuteItem(game, selectedUnit.id, index);
    if (res.ok) {
      cauldronMessage = 'Сокровище переплавлено в ману.';
      sfx.play('item');
      afterAction();
    } else {
      cauldronMessage = res.message ?? 'Не удалось переплавить.';
      sfx.play('error');
    }
  }

  function itemBonusText(defId: string): string {
    const def = ITEMS[defId];
    if (!def) return '';
    const parts: string[] = [];
    if (def.usable && def.combat > 0 && !def.ranged) parts.push(`+${def.combat} атака`);
    if (def.usable && def.defence > 0) parts.push(`+${def.defence} защита`);
    if (def.ranged) parts.push(def.id.includes('magic') ? 'лук: 22/30 маг.' : 'лук: 16/15');
    if (def.edible) parts.push('+10 кон., +40 вын.');
    if (def.potion) parts.push('зелье');
    if (def.treasure) parts.push(`${def.treasure} очк. при портале`);
    if (def.id === 'key') parts.push('открывает сундук');
    if (def.id === 'chest') parts.push('нужен ключ');
    return parts.join(' · ');
  }

  function onDialogueChoice(i: number): void {
    if (!game || !dialogue) return;
    const res = chooseDialogue(game, i);
    sfx.play(res.ok ? 'click' : 'error');
    if (res.ok) afterAction();
    else draw();
  }

  function toggleSubdue(): void {
    if (!game || !selectedUnit || !isHumanTurn) return;
    pendingSpell = null;
    pendingSubdue = !pendingSubdue;
    message = pendingSubdue ? 'Оглушить (8 AP): выберите соседнюю цель.' : '';
    sfx.play('click');
    draw();
  }

  function selectAlly(unitId: number): void {
    if (!game) return;
    if (pendingSpell) {
      pendingSpell = null;
      message = '';
    }
    pendingSubdue = false;
    selectedUnitId = unitId;
    sfx.play('click');
    draw();
  }
</script>

<svelte:window onbeforeunload={onBeforeUnload} onpointerdown={() => sfx.unlock()} onkeydown={onWindowKeyDown} onkeyup={onWindowKeyUp} onblur={() => setAltDown(false)} />
<input class="file-input" type="file" accept=".json,application/json" bind:this={fileInput} onchange={onImportFile} />

{#if screen === 'menu'}
  <main class="menu">
    <div class="menu-bg" aria-hidden="true">
      <div class="bg-fallback"></div>
      <MenuBattle />
      <div class="bg-fog fog-a"></div>
      <div class="bg-fog fog-b"></div>
      <div class="bg-rays"></div>
      <div class="bg-glow glow-a"></div>
      <div class="bg-glow glow-b"></div>
      <div class="bg-veil"></div>
      <div class="embers">
        {#each embers as e}
          <span
            class="ember"
            style={`left:${e.left}%; width:${e.size}px; height:${e.size}px; animation-delay:${e.delay}s; animation-duration:${e.duration}s; --drift:${e.drift}px;`}
          ></span>
        {/each}
      </div>
    </div>

    <div class="menu-content">
      <header class="menu-header">
        <div class="title-ornament"><span></span><b>✦ ✦ ✦</b><span></span></div>
        <h1 data-text="LORDS OF CHAOS">LORDS OF CHAOS</h1>
        <p class="subtitle">Веб-ремейк по правилам оригинальной игры · ZX Spectrum · 1990</p>
        <p class="tagline">Тьма древних холмов ждёт своего волшебника</p>
      </header>

      <!-- Visual breathing room: the live 3D battle shows through here. -->
      <section class="hero-stage" aria-hidden="true">
        <div class="hero-caption">
          <span class="hero-caption-line"></span>
          <span class="hero-caption-text">Случайная карта · битва двух волшебников</span>
          <span class="hero-caption-chevron">▾</span>
          <span class="hero-caption-line"></span>
        </div>
      </section>

      <section class="scenarios">
        {#each SCENARIOS as sc}
          <button class="scenario-card scroll-card" class:active={sc.id === scenarioId} onclick={() => (scenarioId = sc.id)}>
            {#if sc.id === scenarioId}
              <span class="wax-seal" aria-hidden="true">✦</span>
            {/if}
            <h2>{sc.name}</h2>
            <p>{sc.description}</p>
            <p class="meta">Портал: раунд {sc.portalBase}+1d{sc.portalRandom} · держится {sc.portalDuration} раундов · карта 36×36</p>
          </button>
        {/each}
      </section>

      <section class="scroll-panel options-scroll">
        <h3 class="scroll-title">Ритуал призыва</h3>
        <div class="options">
          <label>Игроков-людей:
            <select bind:value={playersCount}>
              {#each Array.from({ length: scenario.maxPlayers }, (_, i) => i + 1) as n}
                <option value={n}>{n}</option>
              {/each}
            </select>
          </label>
          <label>Сид:
            <input type="number" bind:value={seed} />
          </label>
          <label>Вид:
            <select bind:value={viewMode}>
              <option value="iso">3D (изометрия)</option>
              <option value="flat">3D (сверху)</option>
            </select>
          </label>
          <button class="primary" onclick={startGame}>Начать сценарий</button>
        </div>
        <div class="menu-extra">
          {#if autosaveInfo}
            <button class="continue-btn" onclick={continueAutosave} title={`${autosaveInfo.scenarioName}, раунд ${autosaveInfo.turn}`}>
              Продолжить: {autosaveInfo.scenarioName} · раунд {autosaveInfo.turn}
            </button>
          {/if}
          {#if manualInfo}
            <button class="continue-btn" onclick={loadManualSave} title={`${manualInfo.scenarioName}, раунд ${manualInfo.turn}`}>
              Загрузить сохранение: {manualInfo.scenarioName} · раунд {manualInfo.turn}
            </button>
          {/if}
          <button class="continue-btn" onclick={importClick}>Загрузить из файла…</button>
          <button class="continue-btn sound-btn" onclick={toggleSound} title="Звук вкл/выкл">
            {muted ? '♪ Звук выкл' : '♪ Звук вкл'}
          </button>
          {#if saveMessage}<span class="save-msg">{saveMessage}</span>{/if}
        </div>
      </section>

      <section class="scroll-panel campaign-panel">
        <h3 class="scroll-title">Кампания</h3>
        {#if campaign}
          <p class="campaign-status">
            Волшебник кампании: бюджет <b>{designBudget(campaign.design)} XP</b>, пройдено сценариев: <b>{campaign.completed.length} / {SCENARIOS.length}</b>, сумма очков: <b>{campaign.totalScore}</b>.
            {#if isCampaignComplete(campaign)}<br /><b>Кампания пройдена!</b>{/if}
          </p>
          <div class="campaign-actions">
            <button class="continue-btn" onclick={continueCampaign}>Продолжить кампанию: {campaignNextName}</button>
            <button class="continue-btn" onclick={startNewCampaign}>Новая кампания</button>
            <button class="continue-btn" onclick={resetCampaign}>Сбросить кампанию</button>
          </div>
        {:else}
          <p class="campaign-status">Три сценария подряд одним волшебником: за каждый пройденный сценарий начисляется XP, который тратится в дизайнере волшебника.</p>
          <div class="campaign-actions">
            <button class="continue-btn" onclick={startNewCampaign}>Начать кампанию</button>
          </div>
        {/if}
        {#if campaignMsg}<span class="save-msg">{campaignMsg}</span>{/if}
      </section>

      <section class="scroll-panel campaign-panel story-panel">
        <h3 class="scroll-title">Сюжетная кампания «Северная Корна»</h3>
        {#if story && storyMission}
          <p class="campaign-status">
            Пройдено миссий: <b>{story.completed.length} / {MISSIONS.length}</b> · бюджет волшебника: <b>{designBudget(story.design)} XP</b> · флаги: <b>{story.flags.length}</b>
            {#if isStoryComplete(story)}<br /><b>Кампания пройдена!</b>{/if}
          </p>
          <p class="campaign-status">
            Текущая миссия: <b>Миссия {storyMission.order}. {storyMission.title}</b> — {storyMission.situation}
          </p>
          <div class="campaign-actions">
            <button class="continue-btn" onclick={continueStory}>Продолжить сюжетную кампанию</button>
            <button class="continue-btn" onclick={() => { if (story) downloadStory(story); storyMsg = 'Файл прогресса кампании скачан.'; sfx.play('save'); }}>Экспорт прогресса</button>
            <button class="continue-btn" onclick={importClick}>Импорт прогресса из файла…</button>
            <button class="continue-btn" onclick={startNewStory}>Начать сюжетную кампанию заново</button>
            <button class="continue-btn" onclick={resetStory}>Сбросить</button>
          </div>
          {#if story.flags.length > 0}
            <details class="fragment-journal">
              <summary>Журнал фрагментов и решений ({story.flags.length})</summary>
              <ul>
                {#each story.flags as f}
                  <li>{FRAGMENT_LABELS[f] ?? f}</li>
                {/each}
              </ul>
            </details>
          {/if}
        {:else}
          <p class="campaign-status">20 миссий в четырёх актах: один волшебник, сюжетные цели, флаги решений и четыре концовки. Сюжет — по документу <code>docs/suget.md</code>.</p>
          <div class="campaign-actions">
            <button class="continue-btn" onclick={startNewStory}>Начать сюжетную кампанию</button>
          </div>
        {/if}
        {#if storyMsg}<span class="save-msg">{storyMsg}</span>{/if}
      </section>

      <section class="scroll-panel designer">
        <div class="designer-target-row">
          <label>Волшебник:
            <select bind:value={designerTarget}>
              <option value="scenario">Обычный сценарий</option>
              <option value="campaign" disabled={!campaign}>Кампания (3 сценария)</option>
              <option value="story" disabled={!story}>Сюжетная кампания</option>
            </select>
          </label>
        </div>
        <button class="designer-toggle" onclick={() => (showDesigner = !showDesigner)}>
          Дизайнер волшебника ({designerTargetLabel}) {showDesigner ? '▾' : '▸'} · осталось XP: {designRemaining(activeDesign)} / {designBudget(activeDesign)}
        </button>
        {#if showDesigner}
          <div class="design-blocks">
            <section class="design-block design-block-stats">
              <header class="design-block-head">
                <h4>Характеристики</h4>
                <span class="design-block-meta">{STAT_RULES.length} параметров</span>
              </header>
              <p class="design-block-hint">Базовые параметры волшебника. Нажмите на название — откроется справка с шуткой и формулами.</p>
              <div class="design-stats">
                {#each STAT_RULES as rule}
                  <div class="design-row">
                    <span class="dlabel">
                      <button class="dhelp-label" title="Нажмите для справки" onclick={() => (designerHelp = { kind: 'stat', key: rule.key })}>{rule.label}</button>
                    </span>
                    <button onclick={() => designEdit(() => lowerStat(activeDesign, rule.key))} disabled={!canLowerStat(activeDesign, rule.key)}>−</button>
                    <b>{activeDesign.stats[rule.key]}</b>
                    <button onclick={() => designEdit(() => raiseStat(activeDesign, rule.key))} disabled={!canRaiseStat(activeDesign, rule.key)}>+</button>
                    <span class="dcost">{statRaiseCost(rule, activeDesign.stats[rule.key])} XP</span>
                  </div>
                {/each}
              </div>
            </section>

            <section class="design-block design-block-creatures">
              <header class="design-block-head">
                <h4>Существа</h4>
                <span class="design-block-meta">{creatureSpellIds.length} призывов</span>
              </header>
              <p class="design-block-hint">Призывы: уровень — это количество и сила существ. Нажмите на имя, чтобы увидеть существо в движении (3D), его преимущества и характеристики.</p>
              <div class="design-creatures">
                {#each creatureSpellIds as id}
                  {@const i = SPELL_IDS.indexOf(id)}
                  <div class="design-row">
                    <span class="dlabel">
                      <button class="dhelp-label" title="Существо в движении, преимущества и характеристики" onclick={() => (designerHelp = { kind: 'creature', id })}>{CREATURES[id]?.name ?? SPELLS[id].name}</button>
                    </span>
                    <button onclick={() => designEdit(() => lowerSpell(activeDesign, i))} disabled={!canLowerSpell(activeDesign, i)}>−</button>
                    <b>{activeDesign.spellLevels[i]}</b>
                    <button onclick={() => designEdit(() => raiseSpell(activeDesign, i))} disabled={!canRaiseSpell(activeDesign, i)}>+</button>
                    <span class="dcost">{activeDesign.spellLevels[i] < 8 ? `${spellRaiseCost(SPELLS[id], activeDesign.spellLevels[i])} XP` : 'макс'}</span>
                  </div>
                {/each}
              </div>
            </section>

            <section class="design-block design-block-spells">
              <header class="design-block-head">
                <h4>Заклинания</h4>
                <span class="design-block-meta">{otherSpellIds.length} заклинаний</span>
              </header>
              <p class="design-block-hint">Зелья, стихийные и боевые заклинания. Нажмите на название — откроется справка с анимацией действия.</p>
              <div class="design-spells">
                {#each otherSpellIds as id}
                  {@const i = SPELL_IDS.indexOf(id)}
                  <div class="design-row">
                    <span class="dlabel">
                      <button class="dhelp-label" title="Нажмите для справки" onclick={() => (designerHelp = { kind: 'spell', id })}>{SPELLS[id].name}</button>
                    </span>
                    <button onclick={() => designEdit(() => lowerSpell(activeDesign, i))} disabled={!canLowerSpell(activeDesign, i)}>−</button>
                    <b>{activeDesign.spellLevels[i]}</b>
                    <button onclick={() => designEdit(() => raiseSpell(activeDesign, i))} disabled={!canRaiseSpell(activeDesign, i)}>+</button>
                    <span class="dcost">{activeDesign.spellLevels[i] < 8 ? `${spellRaiseCost(SPELLS[id], activeDesign.spellLevels[i])} XP` : 'макс'}</span>
                  </div>
                {/each}
              </div>
            </section>

            <button class="reset-btn" onclick={() => designEdit(() => resetDesign(activeDesign))}>Очистить всё</button>
          </div>
        {/if}
      </section>

      <section class="scroll-panel">
        <h3 class="scroll-title">Редактор карт</h3>
        <p class="campaign-status">Нарисуйте собственную карту 36×36 из любого террейна и сыграйте на ней против ИИ.</p>
        <div class="campaign-actions">
          <button class="continue-btn" onclick={openEditor}>Открыть редактор карты</button>
        </div>
      </section>
    </div>
    {#if designerHelp && designerHelpEntry}
      <div class="cauldron-overlay designer-help-overlay">
        <button class="cauldron-backdrop" aria-label="Закрыть справку" onclick={() => (designerHelp = null)}></button>
        <div class="cauldron-modal designer-help-modal" role="dialog" aria-modal="true" aria-label={designerHelpEntry.title}>
          <div class="cauldron-head">
            <div>
              <h2>{designerHelpEntry.title}</h2>
              <p class="cauldron-sub">{designerHelpEntry.kindLabel}</p>
            </div>
            <button class="cauldron-close" aria-label="Закрыть" onclick={() => (designerHelp = null)}>✕</button>
          </div>
          <div class="designer-help-preview">
            {#if designerHelp.kind === 'creature'}
              <UnitPreview kind="creature" defId={designerHelp.id} size={136} label={`${designerHelpEntry.title} в движении`} />
            {:else if designerHelp.kind === 'spell'}
              <div class="spell-preview-window">
                <SpellPreview spellId={designerHelp.id} label={`Действие заклинания «${designerHelpEntry.title}»`} />
              </div>
            {:else}
              <UnitPreview kind="wizard" defId="wizard" size={112} label="Волшебник в движении" />
            {/if}
          </div>
          {#if designerHelpEntry.humor}
            <p class="designer-help-humor">{designerHelpEntry.humor}</p>
          {/if}
          <p class="designer-help-summary">{designerHelpEntry.summary}</p>
          {#if designerHelpEntry.features && designerHelpEntry.features.length > 0}
            <div class="designer-help-features">
              <h3>Преимущества</h3>
              <ul>
                {#each designerHelpEntry.features as feature}
                  <li>{feature}</li>
                {/each}
              </ul>
            </div>
          {/if}
          {#if designerHelpEntry.facts.length > 0}
            <dl class="designer-help-facts">
              {#each designerHelpEntry.facts as fact}
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              {/each}
            </dl>
          {/if}
          {#if designerHelpEntry.notes.length > 0}
            <ul class="designer-help-notes">
              {#each designerHelpEntry.notes as note}
                <li>{note}</li>
              {/each}
            </ul>
          {/if}
        </div>
      </div>
    {/if}
  </main>
{:else if screen === 'briefing' && briefingMission && briefing}
  <main class="briefing-screen">
    <div class="briefing-card">
      <div class="briefing-act">Акт {briefingMission.act} · Миссия {briefingMission.order} из {MISSIONS.length}</div>
      <h1 class="briefing-title">{briefingMission.title}</h1>
      <p class="briefing-situation">{briefingMission.situation}</p>
      <div class="briefing-king">
        <div class="briefing-king-name">{briefing.from}</div>
        <p class="briefing-king-text">«{briefing.text}»</p>
      </div>
      <ul class="briefing-facts">
        <li><b>Цель:</b> {briefingMission.goal}</li>
        {#if briefingMission.bonus}<li><b>Необязательно:</b> {briefingMission.bonus}</li>{/if}
        {#if briefingMission.mechanics}<li><b>Механики:</b> {briefingMission.mechanics}</li>{/if}
        {#if briefingMission.story}<li><b>Сюжет:</b> {briefingMission.story}</li>{/if}
        {#if briefingMission.turnLimit !== undefined}<li><b>Лимит ходов:</b> {briefingMission.turnLimit}</li>{/if}
        {#if briefingMission.stealth}<li><b>Стелс:</b> предел тревоги {briefingMission.stealth.maxAlert}</li>{/if}
        {#if briefingMission.cache}<li><b>Тайник:</b> где-то на карте спрятан тайник; свиток с его местом лежит среди руин.</li>{/if}
      </ul>
      <div class="briefing-actions">
        <button class="briefing-start" onclick={launchStoryMission}>Начать миссию</button>
        <button class="briefing-back" onclick={cancelBriefing}>В меню</button>
      </div>
      <p class="briefing-hint">Enter — начать · Esc — в меню</p>
    </div>
  </main>
{:else if screen === 'editor'}
  <main class="editor-screen">
    <header class="editor-head">
      <h1>Редактор карты 36×36</h1>
      <div class="editor-actions">
        <button class="continue-btn" onclick={() => { screen = 'menu'; }}>Назад в меню</button>
        <button class="continue-btn" onclick={editorPlay}>Играть на этой карте</button>
      </div>
    </header>
    <div class="editor-body">
      <div class="editor-canvas-wrap">
        <canvas
          bind:this={editorCanvas}
          width="576"
          height="576"
          class="editor-canvas"
          onclick={onEditorClick}
          oncontextmenu={(e) => { e.preventDefault(); onEditorContext(e); }}
        ></canvas>
      </div>
      <aside class="editor-side">
        <h3>Кисть</h3>
        <div class="editor-brushes">
          {#each EDITOR_BRUSHES as b}
            <button class="brush-btn" class:active={editorBrush === b.char} onclick={() => (editorBrush = b.char)}>
              <span class="brush-swatch" style={`background:#${TERRAIN[b.id].color.toString(16).padStart(6, '0')}`}></span>
              {b.name}
            </button>
          {/each}
        </div>
        <p class="muted">ЛКМ — рисовать кистью, ПКМ — стереть в траву.</p>
        <div class="editor-actions">
          <button class="continue-btn" onclick={editorFill}>Залить кистью</button>
          <button class="continue-btn" onclick={editorExport}>Экспорт в текст</button>
          <button class="continue-btn" onclick={editorImport}>Импорт из текста</button>
        </div>
        <textarea class="editor-text" rows="12" bind:value={editorText} spellcheck="false"></textarea>
        {#if editorMessage}<div class="save-msg">{editorMessage}</div>{/if}
      </aside>
    </div>
  </main>
{:else if game}
  <div class="game">
    <div class="map-wrap">
      <div class="zoom-controls">
        <button title="Приблизить" onclick={() => renderer?.zoomBy?.(1.2)}>+</button>
        <button title="Отдалить" onclick={() => renderer?.zoomBy?.(1 / 1.2)}>−</button>
      </div>
      {#if game.mission && (game.mission.bonusTurnsLeft ?? 0) > 0}
        {@const turnsLeft = game.mission.bonusTurnsLeft ?? 0}
        <div class="bonus-timer shifted" title="Ходов на дополнительную цель">
          <span class="bonus-timer-icon">⏳</span>
          <span class="bonus-timer-text">Доп. цель: <b>{turnsLeft}</b> {turnsLeft === 1 ? 'ход' : turnsLeft < 5 ? 'хода' : 'ходов'}</span>
        </div>
      {/if}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <div class="map" role="application" tabindex="0" bind:this={hostEl} onclick={onCanvasClick} onkeydown={(e) => { if (e.key === 'Escape' && pendingSpell) { pendingSpell = null; message = ''; draw(); } }}></div>
      {#if game.phase === 'gameOver'}
        <div class="gameover">
          {#if game.mission}
            {@const mdef = getMission(game.mission.missionId)}
            <h2>{game.mission.status === 'won' ? 'Миссия выполнена' : 'Миссия провалена'}</h2>
            <p><b>Миссия {mdef.order}. {mdef.title}</b></p>
            {#if game.mission.status === 'lost' && game.mission.failReason}
              <p class="mission-fail">{game.mission.failReason}</p>
            {/if}
            {#if missionProgress}
              <ul class="mission-objectives">
                {#each missionProgress.objectives as obj}
                  <li class:done={obj.done} class:optional={obj.optional}>
                    {obj.done ? '✓' : '○'} {obj.desc}{#if obj.optional} <small>(необязательно)</small>{/if}
                  </li>
                {/each}
              </ul>
            {/if}
            {#if story && !storyOutcome}
              <button class="primary" onclick={claimStoryOutcome}>Принять итог миссии</button>
            {:else if storyOutcome}
              {#if storyOutcome.won}
                <p>Награда: +{mdef.xp} XP волшебнику кампании.</p>
              {:else}
                <p>Миссию можно повторить.</p>
              {/if}
              {#if storyEnding}
                <div class="story-ending">
                  <h3>Концовка: {storyEnding.title}</h3>
                  <p>{storyEnding.text}</p>
                </div>
              {/if}
              {#if storyOutcome.won && storyOutcome.nextMissionId}
                <button class="primary" onclick={() => startStoryMission(storyOutcome!.nextMissionId!)}>Следующая миссия</button>
              {:else if !storyOutcome.won}
                <button class="primary" onclick={() => startStoryMission(game!.mission!.missionId)}>Повторить миссию</button>
              {/if}
              {#if storyOutcome.won && !storyOutcome.nextMissionId}
                <p><b>Сюжетная кампания пройдена!</b></p>
              {/if}
            {/if}
          {:else}
            <h2>Сценарий завершён</h2>
            <p>Победитель: {game.players.find((p) => p.id === game!.winner)?.name ?? '—'}</p>
            <ul>
              {#each game.players as p}
                <li>{p.name}: {p.score} очков{p.exited ? ' (ушёл через портал)' : ''}</li>
              {/each}
            </ul>
          {/if}
          {#if campaignMode && campaign && game.players.some((p) => p.id === 1)}
            {#if !campaignOutcome}
              <button class="primary" onclick={claimCampaign}>Зачесть сценарий кампании</button>
            {:else}
              <p class="campaign-reward">+{campaignOutcome.reward.xpGain} XP волшебнику кампании (очков: {campaignOutcome.reward.score}{campaignOutcome.reward.exited ? ', портал пройден' : ''})</p>
              {#if campaignOutcome.nextScenarioId}
                <button class="primary" onclick={startNextCampaignScenario}>Следующий сценарий кампании</button>
              {:else}
                <p><b>Кампания пройдена!</b></p>
              {/if}
            {/if}
          {/if}
          <button class="primary" onclick={backToMenu}>В меню</button>
        </div>
      {/if}
    </div>

    <aside class="sidebar">
      <div class="topline">
        <span>Раунд <b>{game.turn}</b></span>
        <span>Ход: <b style={`color: #${(currentPlayer?.color ?? 0xffffff).toString(16).padStart(6, '0')}`}>{currentPlayer?.name ?? '—'}</b></span>
        {#if game.portal?.active}
          <span class="portal">Портал ({game.portal.x},{game.portal.y}) · {game.portal.turnsLeft}</span>
        {:else}
          <span class="portal muted">Портал: раунд {game.portalAppearTurn}</span>
        {/if}
      </div>

      <div class="players">
        {#each game.players as p}
          <div class="player-row" class:active={p.id === game.currentPlayer}>
            <span class="dot" style={`background:#${p.color.toString(16).padStart(6, '0')}`}></span>
            <span>{p.name}{p.isAI ? ' (ИИ)' : ''}</span>
            <span class="score">{p.score}</span>
          </div>
        {/each}
      </div>

      {#if game.mission}
        {@const mdef = getMission(game.mission.missionId)}
        <section class="mission-card">
          <h3>Миссия {mdef.order}. {mdef.title}</h3>
          <p class="mission-goal">{mdef.goal}</p>
          {#if missionProgress}
            <ul class="mission-objectives">
              {#each missionProgress.objectives as obj}
                <li class:done={obj.done} class:optional={obj.optional}>
                  {obj.done ? '✓' : '○'} {obj.desc}{#if obj.optional} <small>(необяз.)</small>{/if}
                </li>
              {/each}
            </ul>
          {/if}
          {#if (game.mission.bonusTurnsLeft ?? 0) > 0}
            <p class="mission-limit">Доп. цель: осталось {game.mission.bonusTurnsLeft ?? 0} ходов</p>
          {/if}
          {#if mdef.turnLimit !== undefined}
            <p class="mission-limit">Лимит ходов: {game.turn} / {mdef.turnLimit}</p>
          {/if}
          {#if mdef.stealth}
            <p class="mission-stealth">Тревога: {game.mission.alert ?? 0} / {mdef.stealth.maxAlert}</p>
          {/if}
          {#if mdef.cache}
            {#if game.mission.cacheKnown}
              <p class="mission-cache">Тайник: ({mdef.cache.x}, {mdef.cache.y})</p>
            {:else}
              <p class="mission-cache unknown">Тайник: место неизвестно — ищите свиток на карте</p>
            {/if}
          {/if}
          {#if game.mission.collected.length > 0}
            <p class="mission-journal">Собрано: {game.mission.collected.map((id) => ITEMS[id]?.name ?? id).join(', ')}</p>
          {/if}
          {#if game.mission.flags.length > 0}
            <p class="mission-journal">Решения: {game.mission.flags.map((f) => FRAGMENT_LABELS[f] ?? f).join('; ')}</p>
          {/if}
        </section>
      {/if}

      {#if message}
        <div class="message">{message}</div>
      {/if}

      <div class="actions">
        <button onclick={onEndTurn} disabled={!isHumanTurn}>Завершить ход</button>
        {#if pendingSpell}
          <button onclick={() => { pendingSpell = null; message = ''; draw(); }}>Отменить заклинание</button>
        {/if}
        {#if selectedUnit && isHumanTurn && selectedUnit.owner === game.currentPlayer && !isStunned(selectedUnit)}
          <button class:active-mode={pendingSubdue} onclick={toggleSubdue} title="Нелетальный удар по соседнему юниту (8 AP + 8 выносливости)">
            {pendingSubdue ? 'Отменить оглушение' : 'Оглушить (8 AP)'}
          </button>
        {/if}
        <button onclick={saveManual} disabled={busy} title="Сохранить в ручной слот">Сохранить</button>
        <button onclick={loadManualSave} disabled={busy} title={manualInfo ? `${manualInfo.scenarioName}, раунд ${manualInfo.turn}` : 'Ручное сохранение не найдено'}>Загрузить</button>
        <button onclick={exportSave} disabled={busy} title="Скачать сохранение файлом">Экспорт</button>
        <button onclick={toggleViewMode} title="Переключить вид: изометрия / сверху (клавиша V)">Вид: {viewMode === 'iso' ? '3D' : 'сверху'}</button>
        <button onclick={toggleSound} title="Звук вкл/выкл">{muted ? '♪ выкл' : '♪ вкл'}</button>
        <button onclick={() => { if (game && game.phase === 'playing') persistAuto(); backToMenu(); }} title="Сохранить и выйти в меню">В меню</button>
      </div>
      {#if saveMessage}
        <div class="save-note">{saveMessage}</div>
      {/if}

      {#if allies.length > 0}
        <section class="allies">
          <h3>Союзники <span class="ally-count">{allies.length}</span></h3>
          <div class="ally-list">
            {#each allies as a}
              {@const ratio = Math.max(0, Math.min(1, a.con / a.maxCon))}
              <button
                class="ally-row"
                class:active={a.id === selectedUnitId}
                onclick={() => selectAlly(a.id)}
                title={`${a.name}: ${a.con}/${a.maxCon} HP, ${a.ap} AP`}
              >
                <span class="ally-badge" class:wizard={a.kind === 'wizard'}>{a.kind === 'wizard' ? '✦' : '☠'}</span>
                <span class="ally-main">
                  <span class="ally-name">
                    {a.name}
                    {#if a.flying}<span class="ally-tag">✈</span>{/if}
                    {#if a.engaged}<span class="ally-tag engaged">⚔</span>{/if}
                    {#if a.invisible}<span class="ally-tag">◌</span>{/if}
                    {#if isStunned(a)}<span class="ally-tag engaged">zZ</span>{/if}
                  </span>
                  <span class="ally-bars">
                    <span class="ally-bar con"><span style={`width:${ratio * 100}%`}></span></span>
                    <span class="ally-bar ap"><span style={`width:${Math.max(0, Math.min(100, a.ap))}%`}></span></span>
                  </span>
                </span>
                <span class="ally-num">{a.ap} AP</span>
              </button>
            {/each}
          </div>
        </section>
      {/if}

      {#if selectedUnit}
        <section class="unit-card">
          <h3>
            {selectedUnit.name}
            {#if selectedUnit.kind === 'wizard'}✦{/if}
            {#if selectedUnit.flying} · в воздухе{/if}
            {#if selectedUnit.engaged} · в бою{/if}
            {#if selectedUnit.riding != null} · верхом{/if}
            {#if isStunned(selectedUnit)} · без сознания ({selectedUnit.stunTurns}){/if}
          </h3>
          <div class="unit-preview-window">
            <UnitPreview
              kind={selectedUnit.kind}
              defId={selectedUnit.kind === 'wizard' ? 'wizard' : selectedUnit.defId}
              size={118}
              label={`${selectedUnit.name} в движении`}
            />
          </div>
          <div class="statgrid">
            <span>AP</span><b>{selectedUnit.ap}</b>
            <span>Выносливость</span><b>{selectedUnit.stamina}/{selectedUnit.maxStamina}</b>
            <span>Конституция</span><b>{selectedUnit.con}/{selectedUnit.maxCon}</b>
            <span>Раны</span><b>{selectedUnit.wounds}</b>
            {#if selectedUnit.kind === 'wizard'}
              <span>Мана</span><b>{selectedUnit.mana}/{selectedUnit.maxMana}</b>
              {#if selectedUnit.shieldTurns > 0}
                <span>Щит</span><b>+{selectedUnit.shieldBonus} ({selectedUnit.shieldTurns})</b>
              {/if}
            {/if}
            {#if combatInfo}
              <span>Атака</span>
              <b class="stat-calc">
                {combatInfo.effective}
                <small>
                  {combatInfo.base}{#if combatInfo.item > 0} + {combatInfo.item} предмет{/if}{#if combatInfo.other > 0} + {combatInfo.other} зелье{/if}{#if combatInfo.conRatio > 1} ÷ {combatInfo.conRatio} раны{/if}
                </small>
              </b>
            {/if}
            {#if defenceInfo}
              <span>Защита</span>
              <b class="stat-calc">
                {defenceInfo.effective}
                <small>
                  {defenceInfo.base}{#if defenceInfo.item > 0} + {defenceInfo.item} предмет{/if}{#if defenceInfo.other > 0} + {defenceInfo.other} бонус{/if}{#if defenceInfo.conRatio > 1} ÷ {defenceInfo.conRatio} раны{/if}
                </small>
              </b>
            {/if}
            {#if combatInfo?.itemName || defenceInfo?.itemName}
              <span>В руках</span>
              <b class="stat-calc">
                {combatInfo?.itemName ?? defenceInfo?.itemName}
                {#if combatInfo?.itemName && defenceInfo?.itemName && combatInfo.itemName !== defenceInfo.itemName}
                  <small>щит: {defenceInfo.itemName}</small>
                {/if}
              </b>
            {/if}
            <span>MR</span><b>{selectedUnit.mr}</b>
            {#if selectedUnit.potionTurns > 0}
              <span>Зелье</span><b>тип {selectedUnit.potionType}, ещё {selectedUnit.potionTurns}</b>
            {/if}
          </div>
          <div class="actions">
            <button onclick={onPickUp} disabled={!isHumanTurn}>Поднять (8 AP)</button>
            <button onclick={onFly} disabled={!isHumanTurn}>{selectedUnit.flying ? 'Приземлиться' : 'Взлететь (6 AP)'}</button>
            {#if selectedUnit.riding != null}
              <button onclick={onDismount} disabled={!isHumanTurn}>Спешиться (4 AP)</button>
            {:else if mountCandidate}
              <button onclick={onMountAlly} disabled={!isHumanTurn}>Сесть: {mountCandidate.name} (4 AP)</button>
            {/if}
            {#if selectedOnCauldron}
              <button class="cauldron-btn" onclick={openCauldron} disabled={!isHumanTurn}>Котёл: варить и алхимия</button>
            {/if}
          </div>
          {#if selectedUnit.items.length > 0}
            <div class="items">
              <h4>Предметы</h4>
              {#each selectedUnit.items as it, i}
                <div class="item-row">
                  <span>
                    {itemName(it.defId)}{it.strength ? ` ×${it.strength}` : ''}{it.potionType ? ` (зелье ${it.potionType})` : ''}{selectedUnit.itemInUse === i ? ' ⚔' : ''}
                    {#if itemBonusText(it.defId)}<small class="item-bonus">{itemBonusText(it.defId)}</small>{/if}
                  </span>
                  <button onclick={() => onUseItem(i)} disabled={!isHumanTurn}>Исп.</button>
                  <button onclick={() => onDropItem(i)} disabled={!isHumanTurn}>Бросить</button>
                </div>
              {/each}
            </div>
            {#if carriedTreasure > 0}
              <p class="treasure-note">Сокровищ в руках: <b>{carriedTreasure}</b> очков — засчитываются при выходе через портал.</p>
            {/if}
          {/if}
        </section>
      {/if}

      {#if selectedUnit && selectedUnit.kind === 'wizard'}
        <section class="spellbook">
          <h3>Книга заклинаний</h3>
          {#if spellPreviewId}
            <div class="spell-preview-window">
              <SpellPreview
                spellId={spellPreviewId}
                label={`Действие заклинания «${SPELLS[spellPreviewId].name}»`}
              />
            </div>
          {/if}
          {#if mySpells.length === 0}
            <p class="muted">Нет доступных заклинаний.</p>
          {/if}
          <div class="spellbook-list" role="toolbar" aria-label="Заклинания" aria-orientation="vertical" tabindex="-1" onmouseover={onSpellRowHover} onfocusin={onSpellRowHover}>
            {#each mySpells as s}
              {@const cost = s.def.manaBase * (s.level + 1)}
              <button
                class="spell-row"
                class:selected={pendingSpell === s.id}
                data-spell={s.id}
                disabled={!isHumanTurn || selectedUnit.ap < 8 || (selectedUnit.mana ?? 0) < cost}
                onclick={() => chooseSpell(s.id)}
              >
                <span class="spell-name">{s.def.name}</span>
                <span class="spell-meta">ур. {s.level} · {cost} маны</span>
              </button>
            {/each}
          </div>
        </section>
      {/if}

      <section class="log">
        <h3>Журнал</h3>
        {#each [...game.log].reverse().slice(0, 30) as entry}
          <div class="log-entry {entry.kind}">[{entry.turn}] {entry.text}</div>
        {/each}
      </section>
    </aside>

    {#if dialogue}
      <div class="cauldron-overlay dialogue-overlay">
        <div class="cauldron-modal dialogue-modal" role="dialog" aria-modal="true" aria-label="Диалог">
          <header class="cauldron-head">
            <div>
              <h2>Диалог</h2>
              <p class="cauldron-sub">{dialogue.speaker}</p>
            </div>
          </header>
          <p class="dialogue-text">{dialogue.text}</p>
          <div class="dialogue-choices">
            {#each dialogue.choices as ch, i}
              <button class="continue-btn dialogue-choice" onclick={() => onDialogueChoice(i)}>
                <span class="dialogue-key">{i + 1}</span>
                {ch.text}
              </button>
            {/each}
          </div>
          {#if game.mission?.lastReply}
            <p class="dialogue-reply">{game.mission.lastReply}</p>
          {/if}
        </div>
      </div>
    {/if}

    {#if showCauldron && selectedUnit}
      <div class="cauldron-overlay">
        <button class="cauldron-backdrop" aria-label="Закрыть котёл" onclick={closeCauldron}></button>
        <div class="cauldron-modal" role="dialog" aria-modal="true" aria-label="Котёл">
          <header class="cauldron-head">
            <div>
              <h2>Магический котёл</h2>
              <p class="cauldron-sub">
                {selectedUnit.name} · мана {selectedUnit.mana ?? 0}/{selectedUnit.maxMana ?? 0} · AP {selectedUnit.ap}
              </p>
            </div>
            <button class="cauldron-close" onclick={closeCauldron} aria-label="Закрыть">✕</button>
          </header>

          {#if !selectedOnCauldron}
            <p class="muted">Волшебник должен стоять рядом с котлом.</p>
          {:else}
            <section class="cauldron-section">
              <h3>Сварить зелье</h3>
              {#if cauldronPotions.length === 0}
                <p class="muted">Волшебник не знает ни одного рецепта зелий — поднимите уровень зелья в книге заклинаний.</p>
              {:else}
                {#each cauldronPotions as sp}
                  {@const cost = sp.def.manaBase * (sp.level + 1)}
                  <div class="cauldron-row">
                    <div class="cauldron-info">
                      <b>{sp.def.name}</b>
                      <small>ур. {sp.level} · сила {sp.level} · {sp.def.description}</small>
                    </div>
                    <button
                      class="continue-btn"
                      disabled={!isHumanTurn || selectedUnit.ap < 8 || (selectedUnit.mana ?? 0) < cost || selectedUnit.items.length >= 4}
                      title={selectedUnit.items.length >= 4 ? 'Руки заняты (максимум 4 предмета)' : `8 AP + ${cost} маны`}
                      onclick={() => onBrew(sp.id)}
                    >Сварить · {cost} маны</button>
                  </div>
                {/each}
              {/if}
            </section>

            <section class="cauldron-section">
              <h3>Алхимия: сокровища → мана</h3>
              <p class="cauldron-rates">
                {#each ALCHEMY_RECIPES as r}
                  <span>{r.name} → +{r.mana} маны ({r.ap} AP)</span>
                {/each}
              </p>
              {#if cauldronTreasures.length === 0}
                <p class="muted">В инвентаре нет золота, самоцветов или кольца для переплавки.</p>
              {:else}
                {#each cauldronTreasures as t (t.index)}
                  <div class="cauldron-row">
                    <div class="cauldron-info">
                      <b>{t.name}</b>
                      <small>+{t.mana} маны за {ALCHEMY_AP} AP</small>
                    </div>
                    <button
                      class="continue-btn"
                      disabled={!isHumanTurn || selectedUnit.ap < ALCHEMY_AP || (selectedUnit.mana ?? 0) >= (selectedUnit.maxMana ?? 0)}
                      onclick={() => onTransmute(t.index)}
                    >Переплавить</button>
                  </div>
                {/each}
              {/if}
            </section>
          {/if}

          {#if cauldronMessage}
            <p class="cauldron-msg">{cauldronMessage}</p>
          {/if}
        </div>
      </div>
    {/if}
  </div>
{/if}

<style>
  :global(html), :global(body) { margin: 0; height: 100%; background: #0b0b10; color: #e6e6ee; font-family: system-ui, sans-serif; }
  :global(#app) { height: 100%; }
  /* --- Главное меню: магический фон и свитки --- */
  .menu {
    position: relative;
    min-height: 100%;
    overflow-x: hidden;
    color: #efe3c4;
    font-family: Georgia, 'Palatino Linotype', 'Times New Roman', serif;
  }
  .menu-bg {
    position: fixed; inset: 0; z-index: 0; overflow: hidden; pointer-events: none;
    background: radial-gradient(ellipse at 50% 34%, #22123f 0%, #120a25 44%, #070410 100%);
  }
  .bg-fallback {
    position: absolute; inset: 0;
    background:
      radial-gradient(ellipse at 50% 30%, rgba(120, 70, 220, 0.35), transparent 55%),
      radial-gradient(ellipse at 50% 78%, rgba(255, 130, 50, 0.18), transparent 55%),
      linear-gradient(180deg, #140b28 0%, #0b0617 55%, #05030b 100%);
  }
  .bg-fog {
    position: absolute; inset: -12%;
    mix-blend-mode: screen; filter: blur(46px);
    background:
      radial-gradient(ellipse at 18% 72%, rgba(122, 84, 214, 0.22), transparent 52%),
      radial-gradient(ellipse at 82% 66%, rgba(255, 146, 66, 0.16), transparent 52%);
    animation: fogDrift 26s ease-in-out infinite alternate;
  }
  .fog-b {
    animation-duration: 38s;
    animation-direction: alternate-reverse;
    transform: rotate(180deg);
    opacity: 0.7;
    background:
      radial-gradient(ellipse at 28% 62%, rgba(90, 170, 255, 0.12), transparent 55%),
      radial-gradient(ellipse at 72% 40%, rgba(255, 196, 92, 0.13), transparent 55%);
  }
  @keyframes fogDrift {
    from { transform: translate3d(-2.5%, 1%, 0) scale(1); }
    to { transform: translate3d(2.5%, -1.5%, 0) scale(1.09); }
  }
  .bg-rays {
    position: absolute; left: 50%; top: -14%;
    width: min(72vw, 860px); height: 92vh;
    transform: translateX(-50%);
    background: conic-gradient(from 180deg at 50% 0%,
      transparent 34%, rgba(255, 205, 120, 0.07) 44%,
      rgba(255, 228, 168, 0.16) 50%, rgba(255, 205, 120, 0.07) 56%, transparent 66%);
    filter: blur(16px); mix-blend-mode: screen;
    animation: raysPulse 9s ease-in-out infinite;
  }
  @keyframes raysPulse {
    0%, 100% { opacity: 0.55; }
    50% { opacity: 0.95; }
  }
  .bg-glow { position: absolute; border-radius: 50%; filter: blur(80px); mix-blend-mode: screen; }
  .glow-a { width: 54vw; height: 54vw; left: -14vw; top: -16vw; background: radial-gradient(circle, rgba(124, 62, 255, 0.48), transparent 65%); animation: glowPulse 9s ease-in-out infinite; }
  .glow-b { width: 48vw; height: 48vw; right: -12vw; bottom: -18vw; background: radial-gradient(circle, rgba(255, 146, 40, 0.4), transparent 65%); animation: glowPulse 11s ease-in-out infinite reverse; }
  @keyframes glowPulse { 0%, 100% { opacity: .6; transform: scale(1); } 50% { opacity: .95; transform: scale(1.12); } }
  .bg-veil {
    position: absolute; inset: 0;
    background:
      radial-gradient(ellipse at 50% 40%, rgba(8, 4, 18, 0) 0%, rgba(8, 4, 18, 0.2) 44%, rgba(4, 2, 10, 0.74) 82%, rgba(2, 1, 6, 0.95) 100%),
      linear-gradient(180deg, rgba(4, 2, 10, 0.62) 0%, rgba(4, 2, 10, 0.06) 17%, rgba(4, 2, 10, 0.06) 58%, rgba(4, 2, 10, 0.8) 100%);
  }
  .embers { position: absolute; inset: 0; }
  .ember {
    position: absolute; bottom: -12px; border-radius: 50%;
    background: radial-gradient(circle, #fff2b0 0%, #ffb030 45%, rgba(255,90,10,0) 75%);
    box-shadow: 0 0 8px 2px rgba(255,160,40,0.55);
    opacity: 0;
    animation-name: emberRise;
    animation-timing-function: linear;
    animation-iteration-count: infinite;
  }
  .ember:nth-child(3n) {
    background: radial-gradient(circle, #e8dcff 0%, #a070ff 45%, rgba(120, 70, 255, 0) 75%);
    box-shadow: 0 0 9px 2px rgba(160, 110, 255, 0.55);
  }
  @keyframes emberRise {
    0% { transform: translate(0, 0) scale(0.7); opacity: 0; }
    8% { opacity: .9; }
    55% { opacity: .75; }
    100% { transform: translate(var(--drift, 0px), -104vh) scale(0.25); opacity: 0; }
  }

  .menu-content { position: relative; z-index: 1; max-width: 1040px; margin: 0 auto; padding: 46px 24px 72px; }
  .menu-header { position: relative; text-align: center; margin: 0 0 6px; padding: 6px 0 2px; }
  .menu-header::before {
    content: ''; position: absolute; left: 50%; top: 42%; z-index: -1;
    width: min(820px, 94vw); height: 240px; transform: translate(-50%, -50%);
    background: radial-gradient(ellipse at center, rgba(255, 178, 64, 0.24) 0%, rgba(160, 90, 255, 0.12) 42%, transparent 70%);
    filter: blur(10px); pointer-events: none;
    animation: headerHalo 7s ease-in-out infinite;
  }
  @keyframes headerHalo { 0%, 100% { opacity: .75; } 50% { opacity: 1; } }
  .title-ornament {
    display: flex; align-items: center; justify-content: center; gap: 16px;
    color: #e8bd62; letter-spacing: .5em; font-size: .82rem;
    text-shadow: 0 0 14px rgba(255, 184, 66, .85), 0 1px 2px rgba(0,0,0,.8);
    margin-bottom: 14px;
  }
  .title-ornament span {
    display: block; height: 1px; width: min(140px, 22vw);
    background: linear-gradient(90deg, transparent, rgba(232, 189, 98, 0.75), transparent);
  }
  .title-ornament b { font-weight: 400; transform: translateY(-1px); }
  .menu h1 {
    position: relative;
    font-family: Georgia, 'Palatino Linotype', 'Times New Roman', serif;
    font-size: clamp(2.4rem, 6.2vw, 4.8rem);
    letter-spacing: .15em;
    line-height: 1.02;
    margin: 0 0 12px;
    background: linear-gradient(180deg, #fffbe0 0%, #ffe089 32%, #f0a52e 62%, #bd7c16 80%, #ffe49a 100%);
    -webkit-background-clip: text; background-clip: text; color: transparent;
    filter: drop-shadow(0 3px 0 rgba(38, 14, 0, .9)) drop-shadow(0 0 26px rgba(255, 160, 40, .55)) drop-shadow(0 0 50px rgba(150, 70, 255, .25));
    font-weight: 700;
    animation: titleGlow 6s ease-in-out infinite;
  }
  @keyframes titleGlow {
    0%, 100% { filter: drop-shadow(0 3px 0 rgba(38, 14, 0, .9)) drop-shadow(0 0 22px rgba(255, 160, 40, .45)) drop-shadow(0 0 42px rgba(150, 70, 255, .2)); }
    50% { filter: drop-shadow(0 3px 0 rgba(38, 14, 0, .9)) drop-shadow(0 0 34px rgba(255, 186, 70, .7)) drop-shadow(0 0 64px rgba(160, 80, 255, .38)); }
  }
  .subtitle {
    margin: 0; color: #e0d0aa; font-style: italic;
    font-size: clamp(.78rem, 1.35vw, .98rem);
    text-shadow: 0 1px 4px rgba(0,0,0,.95);
    letter-spacing: .12em;
  }
  .tagline {
    margin: 10px 0 0;
    font-size: clamp(.72rem, 1.15vw, .84rem);
    letter-spacing: .28em; text-transform: uppercase;
    color: #bda77c;
    text-shadow: 0 0 14px rgba(255, 170, 70, .35), 0 1px 3px rgba(0,0,0,.9);
  }

  .scroll-panel {
    position: relative;
    margin: 38px 0 0;
    padding: 28px 34px 30px;
    color: #2b1a0b;
    border-radius: 3px;
    background:
      radial-gradient(ellipse at 50% -12%, rgba(255, 232, 180, .38), transparent 58%),
      radial-gradient(ellipse at 50% 112%, rgba(52, 24, 4, .38), transparent 62%),
      repeating-linear-gradient(180deg, rgba(90,55,20,.055) 0 2px, transparent 2px 6px),
      linear-gradient(180deg, #e6cd9b 0%, #d7b880 48%, #c09d62 100%);
    box-shadow:
      inset 0 0 64px rgba(70, 34, 8, .55),
      inset 0 0 10px rgba(30, 12, 0, .55),
      0 18px 42px rgba(0, 0, 0, .72),
      0 0 0 1px rgba(255, 214, 140, .14),
      0 0 38px rgba(255, 170, 70, .10);
  }
  .scroll-panel::before,
  .scroll-panel::after {
    content: '';
    position: absolute; left: -18px; right: -18px; height: 24px;
    border-radius: 12px;
    background: linear-gradient(180deg, #8a5a2a 0%, #5e3a16 35%, #3b220b 70%, #6b4520 100%);
    box-shadow: 0 3px 8px rgba(0,0,0,.65), inset 0 1px 0 rgba(255,220,160,.4), inset 0 -2px 3px rgba(0,0,0,.5);
    z-index: 2;
  }
  .scroll-panel::before { top: -13px; }
  .scroll-panel::after { bottom: -13px; }
  .scroll-title {
    margin: 0 0 14px; font-size: 1.08rem; color: #5a1e0a;
    letter-spacing: .1em; text-transform: uppercase;
    border-bottom: 2px solid rgba(90,40,10,.35); padding-bottom: 8px;
  }

  .menu .hero-stage {
    position: relative;
    height: clamp(280px, 44vh, 460px);
    background: transparent; border: none; border-radius: 0; padding: 0; margin: 0;
    display: flex; align-items: flex-end; justify-content: center;
    pointer-events: none;
  }
  .hero-caption {
    display: flex; align-items: center; gap: 14px;
    margin-bottom: 6px;
    color: #e2c48a; font-size: .74rem; letter-spacing: .26em; text-transform: uppercase;
    text-shadow: 0 0 16px rgba(255, 170, 60, .55), 0 1px 4px rgba(0,0,0,.95);
    animation: heroHint 3.2s ease-in-out infinite;
  }
  .hero-caption-line { display: block; width: min(120px, 16vw); height: 1px; background: linear-gradient(90deg, transparent, rgba(226, 196, 138, .6), transparent); }
  .hero-caption-chevron { font-size: .8rem; transform: translateY(-1px); }
  @keyframes heroHint { 0%, 100% { opacity: .7; } 50% { opacity: 1; } }

  .menu .scenarios { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 30px 22px; margin-top: 18px; background: transparent; border: none; padding: 0; }
  .menu .scenario-card {
    position: relative;
    text-align: left;
    cursor: pointer;
    color: #2b1a0b;
    border: none;
    border-radius: 6px;
    padding: 22px 24px 26px;
    font-family: Georgia, 'Palatino Linotype', 'Times New Roman', serif;
    background:
      radial-gradient(ellipse at 25% 0%, rgba(255,250,225,.48), transparent 55%),
      radial-gradient(ellipse at 80% 110%, rgba(52, 24, 4, .3), transparent 60%),
      repeating-linear-gradient(180deg, rgba(90,55,20,.055) 0 2px, transparent 2px 6px),
      linear-gradient(180deg, #e9d6a8 0%, #dcbf86 55%, #c4a468 100%);
    box-shadow: inset 0 0 34px rgba(100, 58, 16, .45), 0 12px 28px rgba(0,0,0,.6), 0 0 22px rgba(255, 150, 50, .06);
    transition: transform .18s ease, box-shadow .18s ease, filter .18s ease;
  }
  .menu .scenario-card::before,
  .menu .scenario-card::after {
    content: ''; position: absolute; left: -10px; right: -10px; height: 14px; border-radius: 7px;
    background: linear-gradient(180deg, #8a5a2a, #4a2c10 55%, #6b4520);
    box-shadow: 0 2px 6px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,220,160,.35);
  }
  .menu .scenario-card::before { top: -9px; }
  .menu .scenario-card::after { bottom: -9px; }
  .menu .scenario-card:hover { transform: translateY(-4px); box-shadow: inset 0 0 30px rgba(110,65,20,.34), 0 18px 34px rgba(0,0,0,.7), 0 0 26px rgba(255, 170, 70, .18); }
  .menu .scenario-card.active {
    background:
      radial-gradient(ellipse at 25% 0%, rgba(255,252,235,.62), transparent 55%),
      radial-gradient(ellipse at 80% 110%, rgba(52, 24, 4, .22), transparent 60%),
      repeating-linear-gradient(180deg, rgba(90,55,20,.05) 0 2px, transparent 2px 6px),
      linear-gradient(180deg, #f2e2b8 0%, #e6cc94 55%, #d2b477 100%);
    box-shadow: inset 0 0 34px rgba(160,100,30,.38), 0 0 0 2px #d6a237, 0 0 30px rgba(255, 180, 60, .55), 0 0 70px rgba(255, 150, 40, .18), 0 16px 32px rgba(0,0,0,.7);
  }
  .menu .scenario-card h2 { margin: 0 0 8px; font-size: 1.16rem; color: #7a1f0c; letter-spacing: .04em; }
  .menu .scenario-card p { margin: 0 0 8px; font-size: .86rem; line-height: 1.4; color: #3d2a14; }
  .menu .scenario-card .meta { font-size: .75rem; color: #7a5d36; font-style: italic; }
  .wax-seal {
    position: absolute; top: -16px; right: 14px; width: 38px; height: 38px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    background: radial-gradient(circle at 35% 30%, #ff6a5a 0%, #b81414 55%, #6e0808 100%);
    color: #ffe9a8; font-size: 1.05rem;
    box-shadow: 0 3px 8px rgba(0,0,0,.6), inset 0 1px 2px rgba(255,200,180,.6), inset 0 -2px 4px rgba(0,0,0,.45);
    transform: rotate(8deg);
    text-shadow: 0 1px 1px rgba(0,0,0,.5);
    z-index: 3;
  }

  .menu .options { display: flex; gap: 18px 22px; align-items: flex-end; flex-wrap: wrap; margin: 0; }
  .menu .options label { display: flex; flex-direction: column; gap: 5px; font-size: .8rem; color: #5a3c18; letter-spacing: .03em; }
  .menu .options select, .menu .options input {
    margin: 0; background: rgba(255,248,225,.75); color: #2b1a0b;
    border: 1px solid #8a642f; border-radius: 5px; padding: 6px 10px;
    font-family: inherit; font-size: .88rem;
    box-shadow: inset 0 1px 3px rgba(60,30,5,.3);
  }
  .menu .options select:focus, .menu .options input:focus { outline: 2px solid #c9972e; }
  .menu button.primary {
    margin-left: auto;
    background: linear-gradient(180deg, #ffe27a 0%, #f0b62c 45%, #b8730f 100%);
    color: #2b1204;
    border: 2px solid #ffeaa0;
    border-radius: 8px;
    font-family: Georgia, 'Palatino Linotype', 'Times New Roman', serif;
    font-weight: 700;
    font-size: 1rem;
    letter-spacing: .06em;
    padding: 11px 24px;
    box-shadow: 0 0 22px rgba(255,180,60,.5), 0 4px 12px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,220,.8);
    text-shadow: 0 1px 0 rgba(255,240,190,.6);
  }
  .menu button.primary:hover:not(:disabled) {
    background: linear-gradient(180deg, #fff0a8 0%, #ffc94a 45%, #c98218 100%);
    box-shadow: 0 0 30px rgba(255,200,80,.75), 0 4px 14px rgba(0,0,0,.55);
    transform: translateY(-1px);
  }

  .file-input { display: none; }
  .menu-extra { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 18px; padding-top: 14px; border-top: 1px dashed rgba(90,45,10,.35); }
  .menu .continue-btn {
    background: linear-gradient(180deg, #f0dfb2 0%, #d8bc84 55%, #bf9c60 100%);
    color: #3a2208; border: 1px solid #8a642f; border-radius: 6px;
    font-family: inherit; font-size: .84rem; font-weight: 700; letter-spacing: .02em;
    padding: 7px 14px; cursor: pointer;
    box-shadow: inset 0 1px 0 rgba(255,245,215,.6), 0 3px 8px rgba(0,0,0,.35);
  }
  .menu .continue-btn:hover { background: linear-gradient(180deg, #fff0c8 0%, #e8cc94 55%, #cfa86a 100%); transform: translateY(-1px); }
  .menu .continue-btn.sound-btn { margin-left: auto; }
  .menu .save-msg { flex-basis: 100%; font-size: .8rem; color: #6a1f10; font-style: italic; }

  .menu .designer { margin-top: 34px; }
  .menu .designer-target-row { display: flex; gap: 10px; margin-bottom: 10px; }
  .menu .designer-target-row label { display: flex; align-items: center; gap: 8px; font-size: .82rem; color: #5a3c18; }
  .menu .designer-target-row select { background: rgba(255,248,225,.75); color: #2b1a0b; border: 1px solid #8a642f; border-radius: 5px; padding: 4px 8px; font-family: inherit; font-size: .82rem; }
  .menu .designer-toggle {
    width: 100%; text-align: left; display: flex; align-items: center; gap: 8px;
    background: rgba(90,45,10,.12); color: #4a1e0a; border: 1px dashed rgba(90,45,10,.5);
    border-radius: 6px; padding: 9px 14px; font-family: inherit; font-size: .95rem; font-weight: 700;
    letter-spacing: .03em;
  }
  .menu .designer-toggle:hover { background: rgba(90,45,10,.2); }
  .menu .design-blocks { margin-top: 14px; }
  .menu .design-block {
    margin-top: 14px; padding: 12px 14px 14px; border-radius: 8px;
    background: rgba(255, 250, 235, 0.32);
    border: 1px solid rgba(90, 45, 10, 0.28);
    box-shadow: inset 0 1px 0 rgba(255, 250, 235, 0.5), 0 2px 6px rgba(60, 30, 5, 0.12);
  }
  .menu .design-block-stats { border-left: 4px solid #8a642f; }
  .menu .design-block-creatures { border-left: 4px solid #6a8a2f; }
  .menu .design-block-spells { border-left: 4px solid #8a3f6a; }
  .menu .design-block-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
  .menu .design-block-head h4 { margin: 0; font-size: .95rem; letter-spacing: .08em; text-transform: uppercase; color: #5a1e0a; }
  .menu .design-block-meta { font-size: .72rem; color: #7a5d36; font-style: italic; }
  .menu .design-block-hint { margin: 5px 0 8px; font-size: .76rem; line-height: 1.4; color: #6a4a22; }
  .menu .design-stats, .menu .design-creatures, .menu .design-spells { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 2px 22px; }
  .menu .design-row { display: flex; align-items: center; gap: 6px; font-size: .82rem; padding: 2px 0; color: #33200e; border-bottom: 1px dotted rgba(90,55,20,.15); }
  .menu .design-row .dlabel { flex: 1; min-width: 0; }
  .menu .design-row button.dhelp-label {
    background: none; border: none; box-shadow: none; padding: 0;
    color: inherit; font-family: inherit; font-size: inherit; text-align: left;
    cursor: help; text-decoration: underline dotted rgba(90, 45, 10, .55);
    text-underline-offset: 2px;
  }
  .menu .design-row button.dhelp-label:hover { color: #7a1f0c; background: none; text-decoration-color: #7a1f0c; }
  .menu .design-row b { min-width: 28px; text-align: center; color: #5a1e0a; }
  .menu .design-row .dcost { min-width: 52px; text-align: right; color: #7a5d36; font-size: .74rem; font-style: italic; }
  .menu .design-row button, .menu .reset-btn {
    background: linear-gradient(180deg, #6b4520, #3d240c); color: #f4e2b8; border: 1px solid #2a1706;
    border-radius: 4px; padding: 1px 8px; font-family: inherit; font-size: .8rem;
    box-shadow: inset 0 1px 0 rgba(255,220,160,.3);
  }
  .menu .design-row button:hover:not(:disabled), .menu .reset-btn:hover:not(:disabled) { background: linear-gradient(180deg, #86602f, #4f3012); }
  .menu .reset-btn { margin-top: 14px; padding: 6px 14px; font-size: .82rem; }
  @media (max-width: 640px) {
    .menu-content { padding: 28px 14px 48px; }
    .scroll-panel { padding: 22px 18px 24px; }
    .menu button.primary { margin-left: 0; width: 100%; }
  }

  .game { display: flex; height: 100%; }
  .map-wrap { flex: 1; position: relative; min-width: 0; background: #0b0b10; }
  .map { width: 100%; height: 100%; cursor: crosshair; }
  .zoom-controls { position: absolute; top: 10px; left: 10px; display: flex; flex-direction: column; gap: 4px; z-index: 5; }
  .zoom-controls button { width: 30px; height: 30px; font-size: 1rem; font-weight: 700; }
  .bonus-timer { position: absolute; top: 10px; left: 10px; z-index: 6; display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 8px; background: rgba(26, 20, 46, 0.9); border: 1px solid #c9972e; box-shadow: 0 0 14px rgba(255, 190, 70, 0.35); color: #ffe9a8; font-size: 0.82rem; pointer-events: none; }
  .bonus-timer.shifted { left: 52px; }
  .bonus-timer-icon { font-size: 0.95rem; }
  .bonus-timer-text b { color: #fff2b0; }
  .map :global(canvas) { display: block; width: 100%; height: 100%; }
  .gameover { position: absolute; inset: 0; background: rgba(8,8,14,0.86); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; text-align: center; }
  .gameover h2 { color: #ffd040; margin: 0; }
  .sidebar { width: 340px; flex-shrink: 0; height: 100%; overflow-y: auto; background: #12121a; border-left: 1px solid #23233a; padding: 12px; box-sizing: border-box; }
  .topline { display: flex; gap: 10px; flex-wrap: wrap; font-size: 0.82rem; margin-bottom: 8px; }
  .portal { color: #ffff70; }
  .muted { color: #75758c; }
  .players { display: flex; flex-direction: column; gap: 4px; margin-bottom: 8px; }
  .allies { padding: 8px; }
  .ally-count { color: #9a9ab0; font-weight: 400; font-size: 0.78rem; margin-left: 4px; }
  .ally-list { display: flex; flex-direction: column; gap: 4px; max-height: 210px; overflow-y: auto; }
  .ally-row { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; padding: 5px 7px; border-radius: 6px; background: #1b1b2b; border: 1px solid #2a2a44; color: #e6e6ee; cursor: pointer; font: inherit; font-size: 0.8rem; }
  .ally-row:hover { border-color: #4a4a6e; background: #202036; }
  .ally-row.active { border-color: #ffd040; background: #2e2a1e; box-shadow: 0 0 0 1px rgba(255,208,64,.35); }
  .ally-badge { width: 22px; height: 22px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; border-radius: 50%; background: #2a2a44; color: #b8b8d0; font-size: 0.78rem; }
  .ally-badge.wizard { background: #4a3a10; color: #ffd040; }
  .ally-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .ally-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ally-tag { margin-left: 4px; font-size: 0.72rem; color: #80d0ff; }
  .ally-tag.engaged { color: #ff7060; }
  .ally-bars { display: flex; gap: 4px; }
  .ally-bar { flex: 1; height: 4px; border-radius: 2px; background: #10101c; overflow: hidden; }
  .ally-bar > span { display: block; height: 100%; }
  .ally-bar.con > span { background: #50e010; }
  .ally-bar.ap > span { background: #40a0ff; }
  .ally-num { flex-shrink: 0; font-size: 0.72rem; color: #9a9ab0; }
  .player-row { display: flex; align-items: center; gap: 8px; font-size: 0.82rem; padding: 3px 6px; border-radius: 5px; background: #171724; }
  .player-row.active { outline: 1px solid #ffd040; }
  .dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
  .score { margin-left: auto; color: #ffe27a; }
  .message { background: #3a2530; border: 1px solid #6a3a4a; color: #ffb8c8; border-radius: 6px; padding: 6px 8px; font-size: 0.8rem; margin-bottom: 8px; }
  .save-note { color: #9fd0a8; font-size: 0.75rem; margin: -2px 0 8px; }
  .actions { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 8px; }
  section { background: #171724; border: 1px solid #24243a; border-radius: 8px; padding: 8px; margin-bottom: 8px; }
  section h3 { margin: 0 0 6px; font-size: 0.9rem; color: #ffe27a; }
  section h4 { margin: 8px 0 4px; font-size: 0.8rem; color: #b8b8cc; }
  .statgrid { display: grid; grid-template-columns: 1fr auto; gap: 2px 10px; font-size: 0.8rem; }
  .statgrid b { text-align: right; }
  .statgrid b.stat-calc { display: flex; flex-direction: column; align-items: flex-end; line-height: 1.15; }
  .statgrid b.stat-calc small { color: #9a9ab0; font-weight: 400; font-size: 0.68rem; }
  .item-row small.item-bonus { display: block; color: #9a9ab0; font-size: 0.68rem; }
  .treasure-note { margin: 8px 0 0; font-size: 0.75rem; color: #d8c88a; }
  .unit-card .unit-preview-window { display: flex; justify-content: center; margin: 8px 0 10px; }
  .spell-preview-window { border-radius: 10px; overflow: hidden; margin: 8px 0 2px; }
  .spellbook { max-height: 420px; display: flex; flex-direction: column; }
  .spellbook-list { overflow-y: auto; min-height: 0; margin-top: 4px; }
  .spell-row { display: flex; justify-content: space-between; width: 100%; margin-bottom: 3px; text-align: left; }
  .spell-row.selected { border-color: #ffd040; background: #2e2a1e; }
  .spell-meta { color: #9a9ab0; font-size: 0.75rem; }
  .item-row { display: flex; align-items: center; gap: 6px; font-size: 0.8rem; margin-bottom: 3px; }
  .item-row span { flex: 1; }
  .log { font-size: 0.75rem; max-height: 220px; overflow-y: auto; }
  .log-entry { padding: 1px 0; color: #b8b8cc; }
  .log-entry.combat { color: #ff9090; }
  .log-entry.spell { color: #c090ff; }
  .log-entry.turn { color: #80b0ff; }
  .log-entry.system { color: #ffff80; }
  /* Campaign panel, editor */
  .campaign-panel .campaign-status { margin: 0 0 10px; font-size: .88rem; color: #3d2a14; line-height: 1.45; }
  .campaign-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .campaign-reward { color: #ffe27a; margin: 6px 0; }
  .mission-card { background: #171724; border: 1px solid #24243a; border-radius: 8px; padding: 8px; margin-bottom: 8px; }
  .mission-card h3 { margin: 0 0 4px; font-size: 0.88rem; color: #ffe27a; }
  .mission-goal { margin: 0 0 6px; font-size: 0.78rem; color: #c8c8dc; }
  .mission-objectives { list-style: none; margin: 6px 0 0; padding: 0; font-size: 0.78rem; text-align: left; }
  .mission-objectives li { margin-bottom: 3px; color: #b8b8cc; }
  .mission-objectives li.done { color: #7fe070; }
  .mission-objectives li.optional { color: #9a94b8; }
  .mission-objectives small { color: #7a7a94; }
  .mission-limit { margin: 6px 0 0; font-size: 0.75rem; color: #ffb070; }
  .mission-journal { margin: 6px 0 0; font-size: 0.74rem; color: #9a94b8; }
  .mission-cache { margin: 6px 0 0; font-size: 0.75rem; color: #ffe27a; }
  .mission-cache.unknown { color: #9a94b8; }
  .mission-stealth { margin: 6px 0 0; font-size: 0.75rem; color: #ffb070; }
  .mission-fail { color: #ff8a8a; }
  .actions button.active-mode { outline: 2px solid #ffd040; background: #2e2a1e; }
  .story-ending { max-width: 520px; background: #1c1830; border: 1px solid #5a44a0; border-radius: 8px; padding: 10px 14px; margin: 8px 0; }
  .story-ending h3 { margin: 0 0 6px; color: #e0b8ff; font-size: 1rem; }
  .story-ending p { margin: 0; font-size: 0.85rem; color: #d8c8ff; }
  .dialogue-overlay { z-index: 50; }
  .dialogue-modal { border-color: #c9972e; box-shadow: 0 0 40px rgba(255, 190, 70, 0.35), 0 18px 50px rgba(0,0,0,0.7); }
  .dialogue-text { margin: 0 0 12px; font-size: 0.92rem; line-height: 1.5; color: #efe3c4; white-space: pre-line; }
  .dialogue-choices { display: flex; flex-direction: column; gap: 6px; }
  .dialogue-choice { display: flex; align-items: center; gap: 8px; text-align: left; }
  .dialogue-key { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 4px; background: #3a2a10; color: #ffd040; font-size: 0.75rem; flex-shrink: 0; }
  .dialogue-reply { margin: 10px 0 0; font-size: 0.8rem; color: #9fd0a8; font-style: italic; }
  .fragment-journal { margin-top: 10px; font-size: .82rem; color: #3d2a14; }
  .fragment-journal summary { cursor: pointer; color: #5a1e0a; font-weight: 700; }
  .fragment-journal ul { margin: 6px 0 0; padding-left: 18px; columns: 2; column-gap: 22px; }
  .fragment-journal li { margin-bottom: 3px; break-inside: avoid; }

  /* --- Брифинг перед миссией --- */
  .briefing-screen {
    min-height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 32px 16px;
    box-sizing: border-box;
    background:
      radial-gradient(ellipse at 50% 0%, rgba(120, 60, 255, 0.22), transparent 60%),
      radial-gradient(ellipse at 50% 100%, rgba(255, 150, 40, 0.18), transparent 55%),
      #0b0b10;
    overflow-y: auto;
  }
  .briefing-card {
    position: relative;
    width: min(680px, 96vw);
    padding: 30px 34px 26px;
    color: #2b1a0b;
    border-radius: 4px;
    font-family: Georgia, 'Palatino Linotype', 'Times New Roman', serif;
    background:
      radial-gradient(ellipse at 20% 0%, rgba(255,248,220,.55), transparent 55%),
      radial-gradient(ellipse at 85% 100%, rgba(120,70,20,.25), transparent 55%),
      repeating-linear-gradient(180deg, rgba(90,55,20,.05) 0 2px, transparent 2px 6px),
      linear-gradient(180deg, #ecd9ad 0%, #e2c893 45%, #d4b67c 100%);
    box-shadow:
      inset 0 0 60px rgba(110,65,20,.42),
      inset 0 0 6px rgba(60,30,5,.5),
      0 18px 50px rgba(0,0,0,.7);
  }
  .briefing-card::before,
  .briefing-card::after {
    content: '';
    position: absolute; left: -16px; right: -16px; height: 22px;
    border-radius: 11px;
    background: linear-gradient(180deg, #8a5a2a 0%, #5e3a16 35%, #3b220b 70%, #6b4520 100%);
    box-shadow: 0 3px 8px rgba(0,0,0,.65), inset 0 1px 0 rgba(255,220,160,.4);
  }
  .briefing-card::before { top: -12px; }
  .briefing-card::after { bottom: -12px; }
  .briefing-act {
    font-size: .78rem; letter-spacing: .12em; text-transform: uppercase; color: #7a5d36;
    margin-bottom: 6px;
  }
  .briefing-title {
    margin: 0 0 12px; font-size: 1.6rem; color: #7a1f0c; letter-spacing: .03em;
    text-shadow: 0 1px 0 rgba(255,235,190,.5);
  }
  .briefing-situation {
    margin: 0 0 16px; font-size: .98rem; line-height: 1.5; color: #3d2a14; font-style: italic;
  }
  .briefing-king {
    margin: 0 0 16px; padding: 12px 16px;
    background: rgba(255, 246, 214, 0.5);
    border-left: 4px solid #b8862a;
    border-radius: 3px;
    box-shadow: inset 0 0 18px rgba(110,65,20,.18);
  }
  .briefing-king-name {
    font-size: .76rem; letter-spacing: .1em; text-transform: uppercase; color: #8a2a12; font-weight: 700;
    margin-bottom: 5px;
  }
  .briefing-king-text { margin: 0; font-size: 1rem; line-height: 1.5; color: #33200e; }
  .briefing-facts {
    margin: 0 0 18px; padding: 0 0 0 18px; font-size: .88rem; line-height: 1.5; color: #3d2a14;
  }
  .briefing-facts li { margin-bottom: 4px; }
  .briefing-facts b { color: #5a1e0a; }
  .briefing-actions { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; }
  .briefing-start {
    background: linear-gradient(180deg, #ffe27a 0%, #f0b62c 45%, #b8730f 100%);
    color: #2b1204; border: 2px solid #ffeaa0; border-radius: 8px;
    font-family: inherit; font-weight: 700; font-size: 1rem; letter-spacing: .05em;
    padding: 10px 22px; cursor: pointer;
    box-shadow: 0 0 18px rgba(255,180,60,.4), 0 4px 10px rgba(0,0,0,.4), inset 0 1px 0 rgba(255,255,220,.8);
  }
  .briefing-start:hover { background: linear-gradient(180deg, #fff0a8 0%, #ffc94a 45%, #c98218 100%); transform: translateY(-1px); }
  .briefing-back {
    background: linear-gradient(180deg, #6b4520, #3d240c); color: #f4e2b8; border: 1px solid #2a1706;
    border-radius: 6px; padding: 9px 16px; font-family: inherit; font-size: .9rem; cursor: pointer;
  }
  .briefing-back:hover { background: linear-gradient(180deg, #86602f, #4f3012); }
  .briefing-hint { margin: 12px 0 0; font-size: .72rem; color: #7a5d36; font-style: italic; }
  .editor-screen { min-height: 100%; background: #0f0f18; color: #e6e6ee; padding: 18px 24px; box-sizing: border-box; }
  .editor-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 16px; }
  .editor-head h1 { margin: 0; font-size: 1.3rem; color: #ffd040; }
  .editor-actions { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0; }
  .editor-body { display: flex; gap: 22px; align-items: flex-start; flex-wrap: wrap; }
  .editor-canvas { display: block; width: min(576px, 80vw); height: auto; border: 2px solid #2a2a44; border-radius: 4px; image-rendering: pixelated; cursor: crosshair; touch-action: manipulation; }
  .editor-side { flex: 1; min-width: 260px; max-width: 420px; }
  .editor-side h3 { margin: 0 0 8px; color: #ffe27a; font-size: 0.95rem; }
  .editor-brushes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; margin-bottom: 8px; }
  .brush-btn { display: flex; align-items: center; gap: 7px; text-align: left; background: #1b1b2b; color: #e6e6ee; border: 1px solid #2a2a44; border-radius: 6px; padding: 5px 8px; font: inherit; font-size: .8rem; cursor: pointer; }
  .brush-btn:hover { border-color: #4a4a6e; }
  .brush-btn.active { border-color: #ffd040; background: #2e2a1e; }
  .brush-swatch { width: 14px; height: 14px; border-radius: 3px; border: 1px solid rgba(255,255,255,.25); flex-shrink: 0; }
  .editor-text { width: 100%; box-sizing: border-box; margin-top: 8px; background: #14141f; color: #cfd4e6; border: 1px solid #2a2a44; border-radius: 6px; padding: 8px; font-family: ui-monospace, monospace; font-size: 0.72rem; }
  .map { touch-action: manipulation; }
  .cauldron-overlay { position: fixed; inset: 0; z-index: 40; display: flex; align-items: center; justify-content: center; }
  .designer-help-modal { width: min(520px, 92vw); }
  .designer-help-preview { display: flex; justify-content: center; margin: 0 0 12px; }
  .designer-help-preview .spell-preview-window { width: min(300px, 100%); margin: 0; }
  .designer-help-humor {
    margin: 0 0 12px; padding: 8px 12px; font-size: 0.88rem; line-height: 1.45;
    color: #ffe6b0; font-style: italic;
    background: rgba(255, 200, 90, 0.08); border-left: 3px solid #c9972e; border-radius: 4px;
  }
  .designer-help-summary { margin: 0 0 12px; font-size: 0.92rem; line-height: 1.5; color: #efe3c4; }
  .designer-help-features { margin: 0 0 12px; padding: 8px 10px; background: rgba(110, 180, 90, 0.08); border: 1px solid #3f6a3a; border-radius: 8px; }
  .designer-help-features h3 { margin: 0 0 6px; font-size: 0.82rem; letter-spacing: .06em; text-transform: uppercase; color: #a8e08a; }
  .designer-help-features ul { margin: 0; padding-left: 18px; font-size: 0.82rem; line-height: 1.45; color: #d8f0c8; }
  .designer-help-features li { margin-bottom: 4px; }
  .designer-help-facts { display: grid; grid-template-columns: auto 1fr; gap: 4px 14px; margin: 0 0 12px; padding: 8px 10px; background: #1c1830; border: 1px solid #2f2850; border-radius: 8px; font-size: 0.82rem; }
  .designer-help-facts dt { color: #9a94b8; }
  .designer-help-facts dd { margin: 0; color: #ffe9a8; }
  .designer-help-notes { margin: 0; padding-left: 18px; font-size: 0.82rem; line-height: 1.5; color: #cfc4e8; }
  .designer-help-notes li { margin-bottom: 4px; }
  .cauldron-backdrop { position: absolute; inset: 0; background: rgba(4, 3, 10, 0.72); border: none; cursor: pointer; padding: 0; }
  .cauldron-modal { position: relative; width: min(560px, 92vw); max-height: 86vh; overflow-y: auto; background: linear-gradient(180deg, #1b1730 0%, #14111f 100%); border: 1px solid #6a4ab0; border-radius: 12px; box-shadow: 0 0 40px rgba(150, 80, 255, 0.35), 0 18px 50px rgba(0,0,0,0.7); padding: 16px 18px; color: #e6e6ee; }
  .cauldron-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; border-bottom: 1px solid #2c2548; padding-bottom: 10px; margin-bottom: 12px; }
  .cauldron-head h2 { margin: 0; font-size: 1.15rem; color: #e0b8ff; text-shadow: 0 0 14px rgba(180, 100, 255, 0.5); }
  .cauldron-sub { margin: 4px 0 0; font-size: 0.78rem; color: #9a94b8; }
  .cauldron-close { background: #241c3a; color: #cfc4e8; border: 1px solid #4a3c74; border-radius: 6px; width: 30px; height: 30px; cursor: pointer; font-size: 0.9rem; }
  .cauldron-close:hover { background: #32274f; }
  .cauldron-section { margin-bottom: 14px; }
  .cauldron-section h3 { margin: 0 0 8px; font-size: 0.9rem; color: #ffd86a; }
  .cauldron-row { display: flex; align-items: center; gap: 10px; padding: 7px 8px; margin-bottom: 6px; background: #1c1830; border: 1px solid #2f2850; border-radius: 8px; }
  .cauldron-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; font-size: 0.82rem; }
  .cauldron-info small { color: #9a94b8; font-size: 0.72rem; }
  .cauldron-rates { display: flex; flex-wrap: wrap; gap: 6px 12px; margin: 0 0 8px; font-size: 0.74rem; color: #b8a8d8; }
  .cauldron-msg { margin: 8px 0 0; padding: 6px 8px; background: #2a2040; border: 1px solid #5a44a0; border-radius: 6px; font-size: 0.8rem; color: #d8c8ff; }

  @media (max-width: 800px) {
    .game { flex-direction: column; }
    .map-wrap { height: 55vh; }
    .sidebar { width: 100%; height: 45vh; border-left: none; border-top: 1px solid #23233a; }
  }
</style>
