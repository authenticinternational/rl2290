/* =========================================================================
   config.js : the ONLY place to edit settings for the frontend.
   Never put passwords or secret keys here: this file is public on GitHub.
   ========================================================================= */
window.APP_CONFIG = {
  // Paste your deployed Apps Script web app URL (ends with /exec) in Part 4.
  API_URL: "https://script.google.com/macros/s/AKfycbx5v5SpqlJeNTJpMCkxVLA3PLjxPmN-rVdgALy1mbL704Askgu9ilRijVPSwBgJvsic/exec",

  // true  = use sample-data.json (no backend needed)
  // false = use the real Apps Script backend
  USE_SAMPLE_DATA: false,

  POSTS_PER_PAGE: 6,     // posts loaded per "Load more" click
  CACHE_SECONDS: 120,    // browser cache time for public API responses
  REQUEST_TIMEOUT_MS: 15000,

  MAX_VIDEO_MB: 500,     // largest video the admin may upload (keep it the same as MAX_VIDEO_MB in Code.gs)
  MAX_RELAY_MB: 100      // largest video for the slower route through Apps Script (same as MAX_RELAY_MB in Code.gs)
};
