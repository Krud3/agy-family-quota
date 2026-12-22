# Design

## Context

See `proposal.md` for why. The frontend follows `.claude/rules/architecture-frontend.md` and `.claude/rules/frontend.md`. The look is settled: `mockup.html.txt`, approved by the owner on 2026-12-22, has the exact markup, styles, texts and particle code. It is a reference to read, not code to copy: it uses inline styles and a template language of its own.

Checked on 2026-12-22:

- **Bun 1.4.2 ignores the per-file DOM comment** (`@vitest-environment happy-dom`) that [its docs](https://bun.com/docs/test/dom) describe. Registering `happy-dom` in a preload works, with Testing Library, `user-event` and CSS modules, whose class names come out `undefined`. Tried in a separate folder.
- **A DOM registered globally replaces `fetch`** and other globals, so the page's tests can't share a process with the hook's.
- **`happy-dom` has no canvas**: `getContext("2d")` gives `null`.
- **Vite drops code under `if (import.meta.env.DEV)`** from the build. Tried.
- **React and `supabase-js` 2.121.0 together** build to 125 kB compressed.
- **`supabase-js` in a browser** uses the implicit flow by default, and exchanges a PKCE code by itself with `flowType: "pkce"` and `detectSessionInUrl: true` ([PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow)). `signOut()` ends every session unless given `{ scope: "local" }` ([sign out](https://supabase.com/docs/guides/auth/signout)).
- **Google** asks a custom button to carry its "G" in the standard colors, unchanged, on white, with one of its texts, "Continue with Google" among them and translated if needed ([guidelines](https://developers.google.com/identity/branding-guidelines)).
- **Vercel** detects Bun by the lockfile at the repo's root, builds a workspace from its Root Directory, and turns branches off with `git.deploymentEnabled`, where a branch that matches several rules deploys if one is `true` ([git](https://vercel.com/docs/project-configuration/git-configuration), [monorepos](https://vercel.com/docs/monorepos)).

## Goals / Non-Goals

**Goals:** the approved look, on a phone too; every figure taken from the database; a page that can be tried whole on this machine, without Google and without the real project.

**Non-Goals:** working offline, server rendering, and browsers older than those with `light-dark()` (May 2024).

## Decisions

### Few libraries

`@supabase/supabase-js` is the only new library in the page. Routing, loading data and translations are small modules of our own, because four fixed views, a handful of reads and two languages don't pay for React Router, TanStack Query and i18next. If the page grows past that, each has its own segment to be replaced in.

### Files

```
web/
  public/look.js               sets the look before the first paint
  tests/dom.ts                 the tests' preload: DOM, cleanup, time zone, environment
  tests/backend.ts             a fake Supabase: replaces fetch, answers tables and functions
  bunfig.toml                  [test] preload
  vercel.json
  src/
    app/
      entry/main.tsx           mounts App
      entry/dev-sign-in.ts     only in development
      shell/                   App, Header, Tabs: who gets in, the views, the badge
      styles/                  global styles
    pages/
      sign-in/                 the sign-in page and the account outside the family
      week/ gifts/ month/ devices/
    entities/
      member/                  the session, the current member, the family, MemberName
      week/                    week_shares and quota_status, the groups' names
      gift/                    gifts, their functions and their errors; the provider
    shared/
      api/                     the client, the database's types, Refused
      loading/                 useLoad, Loading, LoadingFailed
      routing/                 the views' addresses, useAddress, Link
      i18n/                    the language's provider and switch, useTexts, formatters
      theme/                   tokens, the look's provider and switch
      particles/               ParticleField and Particles
      brand/                   the Antigravity icon and Google's "G"
      ui/                      Button, Panel, Field, PageTitle, Bar, StatusMark, Row
```

Each slice has `ui/`, and `api/` or `model/` where it needs them, with its public `index.ts`. Styles are CSS modules next to their component, with tokens only. Tests sit next to what they test, `<Name>.test.tsx`. `pages/home` goes away.

Each page keeps its texts in `config/texts.ts`, as an `en` object and an `es` one typed `typeof en`, so a missing translation fails the typecheck. `shared/i18n` holds only the mechanism.

New modules of Shared have to be listed in `tests/architecture/frontend.test.ts`. One task lists them all, so that parallel tasks don't edit the same file. Until then that test fails, which is expected.

### Reading the database

- **Types** are generated from the local database, `supabase gen types`, into `shared/api/database.types.ts`, by `scripts/dev/types.sh`. `scripts/dev/test.sh` compares them after resetting the database, so a migration that renames a column fails the check and then the page's typecheck. Postgres reports every column of a view as nullable: each entity says which can't be with `overrideTypes`, once, where it reads.
- **`useLoad(load)`** gives `loading`, `failed` or `ready` with the data, and `reload`. It refreshes each minute while the page is visible and when it becomes visible, ignores answers that arrive out of order, and keeps the last data when a refresh fails.
- **No math in the page.** Shares, states, parts and verdicts come from the views. Two things are only presentation: the points a member has unused, `share - used` in whole points rounded down, and the bars' scale. The database still decides whether a gift fits.
- **The bars' scale** is 40%, or the largest use or share of the group when it's over that. In a family of one the share is 100%.
- **Percentages** show at most one decimal, `24%`, `16.7%`, rounded.
- **What each view reads:** the week, `week_shares` and `quota_status`. Gifts, `gifts` for the weeks in `week_shares`. The month, `month_members`, `month_weeks` and `month_verdicts`. Devices, `devices` by `member_id` with no `revoked_at`.
- **The gifts' provider** sits in the shell, since the header's badge and the gifts view share the same data.

### Errors

The functions answer in English, with `22023` or `42501` and a fixed message. `entities/gift` maps each message to a text in both languages, and `tests/gift-errors.test.ts` reads the messages out of the migrations and fails when one has no text. Matching messages is fragile without that test, and error codes of our own would need a migration the owner has to apply. A message with no text shows the general one.

### Signing in

- One client, with `flowType: "pkce"`, so no token travels in the address.
- `signInWithOAuth({ provider: "google", options: { redirectTo: <origin>/ } })`. "Use another account" signs out with `scope: "local"` and adds `queryParams: { prompt: "select_account" }`.
- The current member is the row of `members` whose `user_id` is the session's user and is active. With no row, the account is outside the family. The query failing is a loading error, never that.
- An `error` in the address on return shows "You weren't signed in. Try again.", and is then removed from the address.
- **In development only**, `/?as=ana@example.com` signs in with the sample family's local password. It exists because Google can't be used against the local database without a client secret. The code is under `import.meta.env.DEV`, and the build's check looks for its marker in `dist/`.

### Language and look

- Saved in `localStorage`, as `language` (`en`, `es`) and `look` (`light`, `dark`), only once the visitor switches. Without `language`, it is `es` when `navigator.language` starts with `es`, and `en` otherwise. When storage isn't available, the page works and forgets.
- The look is `data-look` on `<html>`, which sets `color-scheme`, and the tokens use `light-dark()`. `public/look.js` sets it from the `<head>`, as a blocking script, to avoid the flash. It is a file and not inline, so the content policy needs no exception.
- Dates and figures come from `Intl` with `en-US` and `es-CO`, in the device's time zone. Months are dates with no time, formatted as UTC. What they print, for a reset at `2026-12-29T04:17:00Z` in Bogotá:

|            | English                                  | Spanish                                              |
| ---------- | ---------------------------------------- | ---------------------------------------------------- |
| Reset      | `Resets Monday, December 28 at 11:17 PM` | `Se reinicia el lunes, 28 de diciembre, 11:17 p. m.` |
| Read       | `Quota last read 12 minutes ago`         | `Última lectura de la cuota, hace 12 minutos`        |
| Percentage | `24%`                                    | `24%`                                                |
| Month      | `November 2026`, `December so far`       | `Noviembre de 2026`, `Diciembre hasta hoy`           |

The spaces `Intl` prints can be non-breaking or narrow, so tests compare against the formatter or normalize spaces.

### Particles

The mockup's `ParticleField`, ported to TypeScript, with its three sets of options. The pure part, `advance` and `draw`, takes the time and the canvas context as arguments, so tests can give a fake context. With no context, `Particles` draws nothing. Colors come from tokens read when the look changes. `strength`, `gap` and the rest are as in the mockup.

### Fonts

Google Sans Flex, `opsz.css`, and Google Sans Code 400, from Fontsource, under the OFL license. They are served with the page, 136 kB for Latin, instead of from Google Fonts: one origin fewer to allow, and Google doesn't get each visit. Vite must not inline them, `build.assetsInlineLimit: 0`, since the policy allows no `data:` fonts.

### Hosting

A Vercel project with Root Directory `web`. `web/vercel.json` has:

- rewrites of `/gifts`, `/month` and `/devices` to `/index.html`
- `git.deploymentEnabled: { "**": false, "main": true }`: a preview would show unreviewed code with the family's real data. If Vercel reads the pattern differently, the owner sees it in the first pull request, and the setting `Ignored Build Step` does the same
- headers on everything: `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src https://*.supabase.co; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`

`VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are set in Vercel for Production only. Both are public by design: they reach every browser, and row-level security is what protects the data. The build fails when either is missing, or when the key isn't a publishable one, so a secret key can't be shipped by mistake. `scripts/check.sh` builds with sample values, so CI needs no secrets.

The Vercel plugin for Claude Code isn't installed: the owner deploys, and agents never touch the project.

### Trying it locally

- `scripts/dev/web.sh`, which `bun run dev` runs, starts Vite with the address and key that `supabase status` gives.
- `scripts/dev/sample.sh` loads `supabase/sample.sql` into the local database: Ana, Bruno, Carla and Diego with the mockup's figures, set relative to now, all with a password that only exists there. It refuses to run if the database already has members, and has no way to reach the real project.
- `scripts/dev/test.sh` runs `bun test hook tests` and the page's tests in `web/` as two processes at once, and sends a path under `web/` to the second. The root `test` script does the same.

### From the mockup

Everything in it is built as it is, checked against this list with the page running, in both languages, both looks, and at 360, 768 and 1280 pixels:

1. Tokens: every color of both looks, type sizes, weights and spacing, radii (9999, 36, 24, 16), 44px targets, 1120px of width.
2. Header: icon, name, language, look, sign out; the four tabs, the current one filled, the badge. All fits at 360px.
3. Sign-in: centered title and introduction, the button, both languages by name, the look; the panel for an account outside the family. No icon there: it is public, and could pass for a page of Google's.
4. Week: title, reading time, one panel per group with what is left, reset, rows with state, figures, bar, mark and gifts, the 5-hour limit, the closing note, and the group with no week.
5. Gifts: what waits, with its actions; what closed; the form and its errors in place; nothing waiting.
6. Month: title, previous and next, the dark verdict panel with its particles, the ranking, the points' table, the weeks that ran out.
7. Devices: the list, revoking in two steps, the form, and the panel with the key and its three copy buttons.
8. Loading with its skeleton rows, and the error with its button.
9. Particles in the background, the sign-in page and the verdict, with the halo behind text over them.

What the mockup doesn't show, or shows differently:

| What                    | How                                                                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The sign-in button      | Gets Google's "G" on a white circle, as its guidelines ask                                                                                                               |
| Dates                   | As `Intl` prints them: "at 11:17 PM", and a comma after the Spanish weekday. "24%" with no space in Spanish                                                              |
| Months                  | A finished one has its year                                                                                                                                              |
| Move down               | "A smaller plan would be enough" / "Les bastaría un plan más pequeño". "No week used more than 20% of either group." / "Ninguna semana usó más del 20% de ningún grupo." |
| Too early               | "It's too early to tell" / "Aún es pronto para saberlo". "It takes two finished weeks of a group." / "Hacen falta dos semanas terminadas de un grupo."                   |
| Stay, with none run out | "No group ran out in the weeks that have ended." / "Ningún grupo se agotó en las semanas que han terminado."                                                             |
| A group never read      | "No machine has reported this group yet." / "Ningún equipo ha informado este grupo todavía."                                                                             |
| No month                | "Nobody has used the quota yet." / "Nadie ha usado la cuota todavía."                                                                                                    |
| No machines             | "No machine reports for you yet." / "Ningún equipo informa por ti todavía."                                                                                              |
| Nobody to ask           | "There's nobody else in the family to ask yet." / "Todavía no hay nadie más en la familia a quien pedirle."                                                              |
| Sign-in canceled        | "You weren't signed in. Try again." / "No se inició la sesión. Intenta de nuevo."                                                                                        |
| An action that fails    | "It couldn't be sent. Try again." / "No se pudo enviar. Intenta de nuevo."                                                                                               |
| While an action runs    | Its button is disabled                                                                                                                                                   |

## Risks / Trade-offs

- [The icon is Google's trademark, in a public repo and page] → One file, `shared/brand/antigravity-icon.svg`, used only in the header, for signed-in members. Replacing the file is enough. It comes from `https://antigravity.google/assets/image/brand/antigravity-icon__full-color.svg`.
- [A wrong setting lets strangers in] → It can't show them data: row-level security gives an account outside the family no rows, already tested in step 2.
- [The new device key is on screen] → It lives only in the view's state, and leaving the view drops it. Then the member revokes that device and creates another.
- [`supabase-js` changes what it sends] → The fake backend is ours, so the last task runs the real page against the real local database.
- [Particles use battery] → They stop out of sight and in hidden tabs, and with reduced motion. One frame took 16.6 ms in the mockup on the owner's machine. Not tried on a phone.
- [A free Supabase project pauses after a week with little activity] → Still open in the vision. The page then shows its loading error.

## Migration Plan

Nothing runs by itself on merging. The owner follows `supabase/README.md`, in this order:

1. In Vercel, import the repo with Root Directory `web` and the two variables, for Production. The first deployment gives the address.
2. In Google Cloud, create the OAuth client, with the page's address as origin and Supabase's callback as redirect.
3. In Supabase, turn on Google with that client, set the Site URL and the one redirect address, exact and with no wildcard, and turn off the Email provider. New sign-ups stay allowed, or a member's first Google sign-in would be refused.

To go back: promote the previous deployment in Vercel. The database and the hook don't depend on the page.
