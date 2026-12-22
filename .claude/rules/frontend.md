---
paths:
  - "web/src/**/*.{ts,tsx,css}"
trigger: model_decision
description: "The frontend's semantic tokens and mockup checklist. Apply when reading or changing files that match web/src/**/*.{ts,tsx,css}."
---

# Frontend

- Colors, font sizes, radii and spacing come from the theme's semantic tokens. When one is missing, add it to the theme instead of writing a raw value. A test fails on a raw color outside the theme, and `scripts/check.sh` runs it.
- For a screen built from a mockup, first list every detail the mockup shows: the layout, sizes and spacing, the texts, and every state, such as empty, loading, error, dark mode and a narrow screen. Build the screen once the owner confirms the list, then check each item against the running app.
