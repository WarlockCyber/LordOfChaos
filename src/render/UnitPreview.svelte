<script lang="ts">
  import { onMount } from 'svelte';
  import { ModelStage, type StageState } from './modelStage';

  let {
    kind,
    defId,
    size = 116,
    label = '',
  }: {
    kind: 'wizard' | 'creature';
    defId: string;
    size?: number;
    label?: string;
  } = $props();

  let canvas: HTMLCanvasElement | undefined = $state();
  let status = $state<StageState>('loading');
  let stage: ModelStage | null = null;
  let shownKey = '';

  // Wide models (dragons, bird-like flyers) need a closer camera in a square
  // preview, otherwise fitting the full wingspan makes the body tiny.
  const PREVIEW_ZOOM: Record<string, number> = {
    wizard: 1.08,
    gold_dragon: 2.25,
    green_dragon: 2.25,
    red_dragon: 2.25,
    pixie: 1.5,
    pegasus: 1.5,
    gryphon: 1.5,
    giant_bat: 1.5,
    harpy: 1.5,
  };

  function load(target: ModelStage, k: 'wizard' | 'creature', id: string): void {
    // "In motion" preview: walk/fly clip when the model has one, idle otherwise;
    // models without animation clips get a slow turntable in ModelStage.
    void target.setUnits([
      { kind: k, defId: id, slot: 'walk', zoom: PREVIEW_ZOOM[id] ?? 1 },
    ]);
  }

  onMount(() => {
    if (!canvas) return;
    stage = new ModelStage(canvas, {
      width: size,
      height: size,
      fov: 30,
      yaw: 0.55,
      elev: 0.18,
      fit: 1.1,
      onState: (s) => {
        status = s;
      },
    });
    shownKey = `${kind}:${defId}`;
    load(stage, kind, defId);
    return () => {
      stage?.destroy();
      stage = null;
    };
  });

  $effect(() => {
    const key = `${kind}:${defId}`;
    if (!stage || shownKey === key) return;
    shownKey = key;
    status = 'loading';
    load(stage, kind, defId);
  });
</script>

<div
  class="unit-preview"
  style={`width:${size}px;height:${size}px`}
  role="img"
  aria-label={label || undefined}
>
  <canvas bind:this={canvas}></canvas>
  {#if status === 'loading'}
    <span class="unit-preview-loading" aria-hidden="true"></span>
  {/if}
</div>

<style>
  .unit-preview {
    position: relative;
    flex-shrink: 0;
    border-radius: 10px;
    border: 1px solid rgba(201, 151, 46, 0.55);
    background: radial-gradient(circle at 50% 32%, #2b2447 0%, #171322 65%, #110e1a 100%);
    box-shadow:
      inset 0 0 18px rgba(120, 80, 200, 0.22),
      0 4px 12px rgba(0, 0, 0, 0.45);
    overflow: hidden;
  }
  .unit-preview::after {
    content: '';
    position: absolute;
    left: 12%;
    right: 12%;
    bottom: 8%;
    height: 24%;
    background: radial-gradient(ellipse at center, rgba(170, 130, 255, 0.24), transparent 70%);
    pointer-events: none;
  }
  canvas {
    position: relative;
    z-index: 1;
    display: block;
    width: 100%;
    height: 100%;
  }
  .unit-preview-loading {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 18px;
    height: 18px;
    margin: -9px 0 0 -9px;
    border-radius: 50%;
    border: 2px solid rgba(255, 226, 160, 0.25);
    border-top-color: rgba(255, 226, 160, 0.9);
    animation: unit-preview-spin 0.8s linear infinite;
  }
  @keyframes unit-preview-spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
