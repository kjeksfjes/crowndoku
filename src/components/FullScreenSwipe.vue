<script setup lang="ts">
import { awaitingSwipe, cancelSwipe } from '../ui/fullScreen'
</script>

<!-- iPhone Safari's way to full screen: the player swipes up once on this overlay (see ui/fullScreen.ts). -->
<template>
  <Transition name="swipe">
    <div v-if="awaitingSwipe" class="swipe-overlay" data-testid="full-screen-swipe" @click="cancelSwipe">
      <svg class="arrow" aria-hidden="true" focusable="false"><use href="#i-swipe-up" /></svg>
      <p class="title" role="status">Swipe up for full screen</p>
      <p class="sub">Tap to cancel. To bring Safari's bars back later, tap the address bar.</p>
    </div>
  </Transition>
</template>

<style scoped>
/* Covers #app, which in this mode is the visible part of the page (style.css). */
.swipe-overlay {
  position: absolute;
  inset: 0;
  z-index: 30;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 6px;
  padding: 24px max(24px, env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom)) max(24px, env(safe-area-inset-left));
  text-align: center;
  background: color-mix(in srgb, var(--bg) 70%, transparent);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  /* The swipe itself scrolls the page, so let it through. */
  touch-action: pan-y;
  cursor: pointer;
}
.arrow {
  width: 44px;
  height: 44px;
  color: var(--gold);
  margin-bottom: 10px;
  animation: lift 1.6s var(--ease-in-out) infinite;
}
.title {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 700;
  color: var(--ink);
}
.sub {
  margin: 0;
  max-width: 28ch;
  font-size: 0.9rem;
  color: var(--ink-soft);
}
@keyframes lift {
  0% {
    transform: translateY(14px);
    opacity: 0;
  }
  30% {
    opacity: 1;
  }
  70% {
    transform: translateY(-14px);
    opacity: 1;
  }
  100% {
    transform: translateY(-20px);
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .arrow {
    animation: none;
  }
}
.swipe-enter-active,
.swipe-leave-active {
  transition: opacity 0.3s ease;
}
.swipe-enter-from,
.swipe-leave-to {
  opacity: 0;
}
</style>
