<script lang="ts">
  import { onMount } from 'svelte';
  import { SpellPreview } from './spellPreview';

  let { spellId, label = '' }: { spellId: string; label?: string } = $props();

  let fxCanvas: HTMLCanvasElement | undefined = $state();
  let modelCanvas: HTMLCanvasElement | undefined = $state();
  let preview: SpellPreview | null = null;

  onMount(() => {
    if (!fxCanvas) return;
    preview = new SpellPreview(fxCanvas, modelCanvas);
    preview.setSpell(spellId);
    return () => {
      preview?.destroy();
      preview = null;
    };
  });

  $effect(() => {
    const id = spellId;
    preview?.setSpell(id);
  });
</script>

<div class="spell-preview" role="img" aria-label={label || 'Действие заклинания'}>
  <canvas class="spell-fx" bind:this={fxCanvas}></canvas>
  <!-- 3D animated models (summons, dragons, curse victim, wizard) over the 2D fx -->
  <canvas class="spell-model" bind:this={modelCanvas} aria-hidden="true"></canvas>
</div>

<style>
  .spell-preview {
    position: relative;
    display: block;
    width: 100%;
    aspect-ratio: 200 / 112;
    border-radius: 10px;
    overflow: hidden;
    background: #14111f;
    border: 1px solid #3a3160;
    box-shadow: inset 0 0 16px rgba(120, 80, 200, 0.18);
  }
  canvas {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
  }
  .spell-fx {
    z-index: 1;
  }
  .spell-model {
    z-index: 2;
    pointer-events: none;
    transform-origin: 50% 50%;
    transition: opacity 0.08s linear;
  }
</style>
