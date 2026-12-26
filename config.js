/* =========================================================================
   config.js : the ONLY place to edit settings for the frontend.
   Never put passwords or secret keys here: this file is public on GitHub.
   ========================================================================= */
window.APP_CONFIG = {
  // Paste your deployed Apps Script web app URL (ends with /exec) in Part 4.
  API_URL: "https://script.google.com/macros/s/AKfycbxAZ8o6xUxbG69Wu86wx1Qm4osHPPlCBwoYouCPMjbxTPVkth5erNXycuPZd21V1krt/exec",

  // true  = use sample-data.json (no backend needed)
  // false = use the real Apps Script backend
  USE_SAMPLE_DATA: false,

  POSTS_PER_PAGE: 6,     // posts loaded per "Load more" click
  CACHE_SECONDS: 120,    // browser cache time for public API responses
  REQUEST_TIMEOUT_MS: 15000,

  MAX_VIDEO_MB: 500,     // largest video the admin may upload (keep it the same as MAX_VIDEO_MB in Code.gs)
  MAX_RELAY_MB: 100      // largest video for the slower route through Apps Script (same as MAX_RELAY_MB in Code.gs)
};

/* =========================================================================
   DEVELOPER INFORMATION (shown on developer.html, opened from the small
   "Developer" link in the footer). Edit the values between the quotes.
   - Leave a value empty ("") or an empty list ([]) and that part is not shown.
   - bio: write "\n" for a new line.
   - photo: a file name in this folder (for example "developer.jpg") or a full https:// link.
   - Only plain text is shown. Links must start with https://
   ========================================================================= */
window.DEVELOPER = {
  name: "",                 // e.g. "Your Name"
  role: "",                 // e.g. "Web Developer"
  photo: "",                // e.g. "developer.jpg"
  bio: "",                  // a few sentences about the developer
  skills: [],               // e.g. ["HTML", "CSS", "JavaScript", "Google Apps Script"]
  email: "",
  phone: "",
  website: "",              // e.g. "https://example.com"
  location: "",             // e.g. "Dhaka, Bangladesh"
  links: [                  // social / portfolio links (label + https link)
    // { label: "GitHub", url: "https://github.com/your-name" },
    // { label: "LinkedIn", url: "https://www.linkedin.com/in/your-name" }
  ],
  note: ""                  // optional short line, e.g. "Available for new projects"
};
