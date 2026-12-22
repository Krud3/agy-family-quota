---
paths:
  - "web/src/**/*.{ts,tsx,css}"
trigger: model_decision
description: "The frontend's architecture. Apply when reading or changing files that match web/src/**/*.{ts,tsx,css}."
---

# Architecture: Feature-Sliced Design

The frontend follows Feature-Sliced Design (FSD) 2.1 as its documentation defines it (https://feature-sliced.design/docs): code is split into layers, each layer into slices by business domain, and each slice into segments by technical purpose (https://feature-sliced.design/docs/reference/layers, https://feature-sliced.design/docs/reference/slices-segments).

## Layers

From top to bottom. A file in a slice imports only from layers strictly below its own.

| Layer | Folder | Holds |
|---|---|---|
| App | `app/` | What makes the app run: routing, entry points, global styles and providers. Made of segments, not slices |
| Pages | `pages/` | Full pages, or large parts of a page in nested routing, one slice per page |
| Widgets | `widgets/` | Large self-contained chunks of UI, each usually delivering a whole use case |
| Features | `features/` | Reused implementations of whole product features: actions that bring the user business value |
| Entities | `entities/` | The business entities the project works with, such as `user` or `product` |
| Shared | `shared/` | Reusable code, especially code detached from the business: the UI kit, the API client, configuration. Made of segments, not slices |

The layers' folders sit at `web/src/`. The theme's tokens are in `shared/theme/`.

`bun test tests/architecture` checks the import rule and the public APIs, that every frontend file sits in a layer, slice and segment, and that every module of Shared, each folder or file right under a segment, is listed in its `SHARED_GENERIC` or its `SHARED_BUSINESS`. The table of layers and the two lists are in `tests/architecture/frontend.test.ts`.

## Rules

- Decide a new file's layer, slice and segment before writing it. If it fits none, ask; in an orchestrated task, say so in your report instead.
- Pages first. Keep a page's UI and logic in its own slice, and move code to a lower layer only when another page needs it. Don't split entities or features off in advance: the later code moves down, the safer the move (https://feature-sliced.design/docs/guides/migration/from-v2-0).
- Slices split pages, widgets, features and entities by business domain, and a slice never imports another slice on its own layer.
- Entities that reference each other are the one exception, through a public API made for the importer: `entities/A/@x/B.ts` holds what `entities/B/` may import from `entities/A/`, read "A crossed with B". Keep these few (https://feature-sliced.design/docs/reference/public-api).
- App and Shared have no slices: their segments import each other freely.
- Every slice, and every segment of App and Shared, has a public API, an `index` file. Code outside it imports only from that file, never from the files inside, so the inside can change freely.
- Name segments by purpose: `ui` for display, `api` for backend calls, `model` for data and business logic, `lib` for code the slice needs, `config` for configuration and feature flags, or a name of your own that says what the code is for. Never by what the code is: `components`, `hooks`, `types`, `utils` and `helpers` say nothing about its purpose.
- Shared holds no business domains: business logic belongs in Entities or higher (https://feature-sliced.design/docs/reference/layers). Generic, and fine in Shared: the API client, and functions that make requests to specific backend endpoints; the UI kit, business-themed but without business logic; libraries with one area of focus each, such as dates; configuration, route constants and translations. Business, and out of Shared: data models, stores and rules about the domain.
- A new module of Shared goes on `SHARED_GENERIC`, so its classification shows in the pull request. `SHARED_BUSINESS` lists business code still parked in Shared while the frontend moves to FSD: it only shrinks, as changes pull each module out to an entity or a feature.
- The docs discourage Widgets: they compose UI and may take on user actions, so their role overlaps that of Features.
- Processes is deprecated: don't create it.
