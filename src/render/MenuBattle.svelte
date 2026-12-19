<script lang="ts">
  import { onMount } from 'svelte';
  import { MenuBattle, type MenuBattleStatus } from './menuBattle';

  let host: HTMLDivElement | undefined = $state();
  let status = $state<MenuBattleStatus>('loading');

  onMount(() => {
    if (!host) return;
    const battle = new MenuBattle(host, (s) => {
      status = s;
    });
    void battle.start();
    return () => battle.destroy();
  });
</script>

<div
  class="menu-battle"
  class:ready={status === 'running'}
  bind:this={host}
  aria-hidden="true"
></div>

<style>
  .menu-battle {
    position: absolute;
    inset: 0;
    opacity: 0;
    transition: opacity 0.7s ease;
  }
  .menu-battle.ready {
    opacity: 1;
  }
  .menu-battle :global(canvas) {
    display: block;
    width: 100%;
    height: 100%;
  }
</style>
