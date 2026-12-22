# Tasks

## 1. Ground

- [x] 1.1 Dependencies, and the page's tests in their own process: the preload with the DOM, cleanup, `TZ=America/Bogota` and the two `VITE_` variables
  - type: integration
  - touches: package.json, web/package.json, bun.lock, web/bunfig.toml, web/tsconfig.json, web/tests/dom.ts, scripts/dev/test.sh
  - after: —
  - verify: a throwaway component test passes through `scripts/dev/test.sh web/...`, and `bun test hook tests` still passes with no DOM in it
- [x] 1.2 The local ground: the database's types and their comparison, the sample family, and `web.sh`
  - type: infra
  - model: sonnet
  - effort: medium
  - touches: scripts/dev/types.sh, scripts/dev/sample.sh, scripts/dev/web.sh, scripts/dev/test.sh, supabase/sample.sql, web/src/shared/api/database.types.ts, package.json
  - resources: local Supabase
  - after: 1.1
  - verify: with the sample loaded, `week_shares` gives the mockup's figures; loading it twice is refused; `test.sh` fails when a column is renamed in the types file and passes when it is restored; none of the scripts can receive `--remote`

## 2. Shared

- [x] 2.1 `shared/theme` and `shared/i18n`: the tokens, the look and the language with their switches, the formatters, and `look.js`
  - type: tdd
  - model: sonnet
  - effort: medium
  - touches: web/src/shared/theme/**, web/src/shared/i18n/**, web/public/look.js, web/index.html, web/src/app/styles/**
  - after: 1.1
  - scenarios: page-shell › The first visit with a device in Spanish; page-shell › The first visit with a device in another language; page-shell › Coming back after switching the language; page-shell › The first visit; page-shell › The device changes; page-shell › Switching the look; page-shell › Coming back after switching the look
- [x] 2.2 `shared/api`, `shared/loading` and `shared/routing`, and the tests' fake backend
  - type: tdd
  - model: opus
  - effort: medium
  - touches: web/src/shared/api/client.ts, web/src/shared/api/client.test.ts, web/src/shared/api/refused.ts, web/src/shared/api/index.ts, web/src/shared/loading/**, web/src/shared/routing/**, web/tests/backend.ts
  - after: 1.2, 2.1
  - scenarios: page-shell › Loading; page-shell › It can't be loaded; page-shell › Coming back to the tab; page-shell › A refresh fails; page-shell › An old answer arrives late; page-shell › Going back; page-shell › An address that doesn't exist
- [x] 2.3 `shared/particles`, `shared/brand` and `shared/ui`
  - type: tdd
  - model: sonnet
  - effort: high
  - touches: web/src/shared/particles/**, web/src/shared/brand/**, web/src/shared/ui/**
  - after: 2.1
  - scenarios: page-shell › Less motion; page-shell › Out of sight; page-shell › Assistive technology
- [x] 2.4 List Shared's modules in the architecture test
  - type: integration
  - touches: tests/architecture/frontend.test.ts, biome.json, web/src/shared/loading/**, web/src/shared/ui/**, web/src/shared/particles/**
  - after: 2.2, 2.3
  - verify: `bun test tests/architecture tests/no-raw-colors.test.ts` passes

## 3. Views

- [x] 3.1 `entities/member` and `pages/sign-in`: the session, who the member is, signing in and out, the account outside the family, and the development sign-in
  - type: tdd
  - model: opus
  - effort: high
  - touches: web/src/entities/member/**, web/src/pages/sign-in/**, web/src/app/entry/dev-sign-in.ts, web/src/app/entry/dev-sign-in.test.ts
  - after: 2.4
  - scenarios: web-access › Signing in; web-access › A sign-in that didn't finish; web-access › Returning later; web-access › An account the family doesn't know; web-access › Using another account; web-access › The check itself fails; web-access › The session ends elsewhere
- [x] 3.2 `entities/week` and `pages/week`
  - type: tdd
  - model: sonnet
  - effort: medium
  - touches: web/src/entities/week/**, web/src/pages/week/**
  - after: 3.1
  - scenarios: week-view › A week with use; week-view › Gemini has no current week; week-view › When it was read; week-view › What is left; week-view › The 5-hour limit; week-view › A limit with no reset time; week-view › A group nobody has used; week-view › Nothing was ever read; week-view › The reader among the others; week-view › A member near their share; week-view › A member past their share; week-view › Gifts in the week; week-view › Reading a bar without seeing it; week-view › Shares larger than the scale
- [x] 3.3 `pages/devices`
  - type: tdd
  - model: opus
  - effort: medium
  - touches: web/src/pages/devices/**
  - after: 3.1
  - scenarios: devices-view › Only their own; devices-view › Revoked devices; devices-view › No machines; devices-view › Creating a key; devices-view › Copying; devices-view › The browser refuses to copy; devices-view › Once saved; devices-view › The key isn't kept; devices-view › No name; devices-view › It can't be created; devices-view › Asking first; devices-view › Confirming; devices-view › Changing their mind; devices-view › It can't be revoked
- [x] 3.4 `entities/gift` and `pages/gifts`, and the test that every refusal in the migrations has its text
  - type: tdd
  - model: opus
  - effort: medium
  - touches: web/src/entities/gift/**, web/src/pages/gifts/**, tests/gift-errors.test.ts
  - after: 3.2
  - scenarios: gifts-view › A request for the member; gifts-view › A request the member made; gifts-view › A request between others; gifts-view › Nothing is waiting; gifts-view › Giving; gifts-view › Declining; gifts-view › Canceling; gifts-view › The answer is refused; gifts-view › Two quick presses; gifts-view › Gifts between others; gifts-view › Another week's gifts; gifts-view › Asking; gifts-view › Points that aren't valid; gifts-view › The request is refused; gifts-view › A reason the page doesn't know; gifts-view › A family of one
- [x] 3.5 `pages/month`
  - type: tdd
  - model: sonnet
  - effort: medium
  - touches: web/src/pages/month/**
  - after: 3.2
  - scenarios: month-view › The month under way; month-view › A finished month; month-view › The first and the last month; month-view › No month yet; month-view › Move up; month-view › Stay; month-view › Move down; month-view › Too early; month-view › The ranking; month-view › Nobody stands out; month-view › Points gifted; month-view › One of three; month-view › No finished week

## 4. The whole page

- [x] 4.1 `app/shell`: who gets in, the header, the tabs with the badge, and the views; the placeholder home goes away
  - type: tdd
  - model: sonnet
  - effort: high
  - touches: web/src/app/**, web/src/pages/home/**
  - after: 3.3, 3.4, 3.5
  - scenarios: web-access › A visitor who isn't signed in; web-access › Coming back as a member; web-access › Signing out from the header; page-shell › Changing view; page-shell › Opening an address directly; page-shell › Requests waiting; page-shell › Switching the language
- [ ] 4.2 Hosting: `vercel.json`, and the build's checks on the two variables and on the development sign-in
  - type: infra
  - model: sonnet
  - effort: medium
  - touches: web/vercel.json, web/vite.config.ts, tests/build.test.ts, scripts/check.sh
  - after: 4.1
  - verify: the build fails without a variable and with a `sb_secret_` key; `dist/` has no trace of the development sign-in and no `data:` font; the built page, served with the headers of `vercel.json`, works with nothing blocked by the policy
- [ ] 4.3 The owner's guide to Vercel, Google and Supabase in the order of the migration plan, the commands in `AGENTS.md`, `README.md`, and the vision's fourth view and dated decisions
  - type: integration
  - touches: supabase/README.md, AGENTS.md, README.md, openspec/context/vision.md, hook/README.md, hook/setup/**
  - after: 4.2
  - verify: each step of the guide matches the current docs of its service, linked; the vision's frontend section has the four views, the languages and the look
- [ ] 4.4 The page running against the local database with the sample family, in a real browser, item by item of the design's list from the mockup, in both languages, both looks and the three widths; then with a family of one
  - type: integration
  - resources: local Supabase
  - touches: web/src/**
  - after: 4.3
  - verify: every item of the list is checked with a screenshot; a gift is asked, given and seen in the week, and a device created and revoked, in the database too; reduced motion keeps the particles still
- [ ] 4.5 Final verification
  - type: integration
  - touches: —
  - after: 4.4
  - verify: `scripts/check.sh` passes
