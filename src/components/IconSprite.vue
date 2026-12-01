<!-- Shared SVG symbols. Always mounted, so gradients referenced by <use> never go missing. -->
<template>
  <svg width="0" height="0" style="position: absolute" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="crown-gold" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fbe08a" />
        <stop offset="0.55" stop-color="#f0b847" />
        <stop offset="1" stop-color="#d9932a" />
      </linearGradient>
      <linearGradient id="crown-band" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#eaa63a" />
        <stop offset="1" stop-color="#c47f1c" />
      </linearGradient>
      <symbol id="i-crown" viewBox="0 0 48 48">
        <path
          d="M9.5 35.5 6 16.5l10.2 8.3L24 10.5l7.8 14.3L42 16.5l-3.5 19z"
          fill="url(#crown-gold)"
          stroke="#8f5c10"
          stroke-width="2.2"
          stroke-linejoin="round"
        />
        <path d="M12.2 31.5 10.4 22l5.2 4.3" fill="none" stroke="#fff6d6" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity=".7" />
        <rect x="8.5" y="34.2" width="31" height="7.6" rx="2.6" fill="url(#crown-band)" stroke="#8f5c10" stroke-width="2.2" />
        <circle cx="6" cy="16.2" r="3.1" fill="#fbe08a" stroke="#8f5c10" stroke-width="2" />
        <circle cx="24" cy="9.6" r="3.4" fill="#fbe08a" stroke="#8f5c10" stroke-width="2" />
        <circle cx="42" cy="16.2" r="3.1" fill="#fbe08a" stroke="#8f5c10" stroke-width="2" />
        <circle cx="24" cy="38" r="2.1" fill="#d8566a" stroke="#8f3040" stroke-width="1.1" />
        <circle cx="16" cy="38" r="1.4" fill="#fff3c9" opacity=".85" />
        <circle cx="32" cy="38" r="1.4" fill="#fff3c9" opacity=".85" />
      </symbol>
      <symbol id="i-swipe-up" viewBox="0 0 24 24">
        <path d="M12 20V5M6 11l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      </symbol>
      <symbol id="i-cross" viewBox="0 0 24 24">
        <path d="M7 7l10 10M17 7 7 17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
      </symbol>
      <symbol id="i-undo" viewBox="0 0 24 24">
        <path d="M9 14 4 9l5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </symbol>
      <symbol id="i-hint" viewBox="0 0 24 24">
        <path d="M9 18h6M10 21h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        <path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
      </symbol>
      <symbol id="i-settings" viewBox="0 0 24 24">
        <path d="M4 7h9M17 7h3M4 17h3M11 17h9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        <circle cx="15" cy="7" r="2.2" fill="none" stroke="currentColor" stroke-width="2" />
        <circle cx="9" cy="17" r="2.2" fill="none" stroke="currentColor" stroke-width="2" />
      </symbol>
      <symbol id="i-back" viewBox="0 0 24 24">
        <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
      </symbol>
      <symbol id="i-close" viewBox="0 0 24 24">
        <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
      </symbol>
    </defs>
  </svg>
</template>
