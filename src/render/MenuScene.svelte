<script lang="ts">
  import { onMount } from 'svelte';
  import { MenuScene, type MenuSceneState } from './menuScene';

  let canvas: HTMLCanvasElement | undefined = $state();
  let status = $state<MenuSceneState>('loading');

  onMount(() => {
    if (!canvas) return;
    const scene = new MenuScene(canvas, (s) => {
      status = s;
    });
    return () => scene.destroy();
  });
</script>

<canvas
  bind:this={canvas}
  class="menu-canvas"
  class:ready={status === 'ready'}
  aria-hidden="true"
></canvas>

<style>
  .menu-canvas {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
    opacity: 0;
    transition: opacity 1.4s ease;
  }
  .menu-canvas.ready {
    opacity: 1;
  }
</style>
