<script setup lang="ts">
defineProps<{ name: 'cross' | 'undo' | 'hint' | 'settings' | 'close' | 'back' }>()
</script>

<template>
  <svg class="app-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use :href="`#i-${name}`" /></svg>
</template>

<style scoped>
.app-icon {
  width: 1.4em;
  height: 1.4em;
  display: block;
}
</style>
