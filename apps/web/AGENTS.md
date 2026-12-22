# Web

## Feature layout

- Compose routes and layouts in `src/app/[locale]/`. Start with Server Components. Put `"use client"` at the boundary that needs interaction, browser APIs, or React hooks.
- Keep each feature's components, queries, mutations, and helpers together under `src/features/<feature>/`. Move shared primitives to `src/components/ui/`, shared compositions to `src/components/`, and reusable infrastructure to `src/lib/`.
- Add copy and accessible names to both catalogs under `src/i18n/messages/`. Use the [localized navigation helpers](src/i18n/navigation.ts) for internal links and redirects. Preserve `/en` and `/pt-br`. Changing Interface Language must preserve the chosen Country Room.

## Components

Read [DESIGN.md](DESIGN.md) before creating or changing any web UI. Follow it for all pages, layouts, components, and states, including both themes.

1. Reuse an existing local component when it meets the need.
2. When shadcn/ui provides a suitable component, add its source to the web app with the shadcn CLI using [components.json](components.json). Style the local copy with the shared theme tokens and patterns in [DESIGN.md](DESIGN.md). Preserve its keyboard and accessibility behavior.
3. Build a custom component only when shadcn/ui has no suitable component. Use the same design rules and shared theme tokens, and compose existing primitives where practical.

## Data and state

- Keep temporary UI state local. Use TanStack Query for remote state managed by the browser. Use the [shared client](src/lib/query-client.ts) to isolate server renders and reuse the browser cache.
- Define `queryOptions` in the feature. Include every input that changes the result in the key. Pass the abort signal and an `@ollu/contracts` schema to [requestJson](src/lib/api.ts). Follow the [Country Room example](src/features/country-room/suggestion.ts). Request suggestions from the browser so the API sees the visitor's network.
- Use `useMutation` for writes. Update or invalidate affected queries on success. Enable retries only for operations safe to repeat. Clear identity-specific cache entries when identity changes.
- Show localized loading, empty, error, and recovery states where applicable. Keep secrets out of `NEXT_PUBLIC_*`, cache keys, and browser errors.

## Verification

Cover contract failures and cache behavior in `test/*.test.ts`. Cover user flows in Playwright `test/*.spec.ts`. For UI changes, check both locales, light and dark themes, keyboard navigation, and desktop and 320 px layouts.
