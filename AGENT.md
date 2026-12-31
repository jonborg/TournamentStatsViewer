# Agent Guide

## Project goal

Build a local-only Por Água Abaixo tournament statistics dashboard using start.gg data. The first supported views are event podiums, recorded character selections, and player entrant history, filterable by year or across all imported years.

## Architecture

- `src/` is the React + TypeScript UI. It calls only the local `/api` endpoints.
- `src/features/` groups UI by capability so future tabs can compose existing feature views.
- `src/shared/` contains reusable API contracts, UI components, and utilities.
- `src/styles/` contains app-wide styling; feature-specific styles live with their feature.
- `server/` is the Node.js + Express API. It owns start.gg API access, pagination, data normalization, and aggregation.
- `data/tournaments.sqlite` is the local SQLite cache. SQLite is an embedded database, not the backend server.
- Vite proxies `/api` to the backend during development. Bind local services to loopback; this app is not intended to be publicly hosted.

## Data and domain rules

- Keep the start.gg token in `.env` as `STARTGG_API_TOKEN`. Never put it in frontend code, return it from an API endpoint, or commit `.env`.
- Import tournaments by start.gg URL or slug. Re-importing a slug replaces its cached tournament data in one database transaction.
- Paginate entrants and sets; do not assume a tournament fits on one API page.
- Podiums are placements 1–3 per event. Team entrants are counted as one placing entrant.
- When deriving statistics from sets, ignore a DQ set entirely if it has no completed games. A DQ in Grand Finals is a podium exception: both Grand Finals players place 2nd, and there is no 1st-place finisher, overriding start.gg standings.
- Keep event podiums split between **Torneio Principal** and **Torneio Extra**. Include only events whose bracket has started (at least one set is active or completed); tournament dates in the past do not imply a bracket has started.
- **Torneio Principal** contains started events scheduled for exactly 15:00 in `Europe/Lisbon`. Use the event start time; if absent, use the earliest scheduled phase-group start time or its wave start time. All other started events belong in **Torneio Extra**, except that event names containing “Amateur Bracket” always belong in Extra even if start.gg reports 15:00. Keep this rule centralized in `src/eventClassification.ts`.
- Character usage counts the character selections recorded on individual games in start.gg sets. Missing selections are not inferred.
- Player history is based on event entrant data. Do not label an entrant record as confirmed attendance.
- Year filtering uses the tournament start timestamp in UTC. Keep the year filter open-ended so future all-year reports need no schema change.
- Preserve start.gg IDs for players, tournaments, events, entrants, and selections wherever available.

## Implementation conventions

- Keep API token handling and start.gg GraphQL calls in `server/`.
- Validate request inputs and surface actionable errors. Do not silently substitute empty or success-shaped results after API failures.
- Keep database writes transactional so an unsuccessful import leaves the previous tournament snapshot intact.
- Use TypeScript types rather than broad casts. Keep the UI responsive and accessible.
- Add focused tests for data aggregation and edge cases when changing domain behavior.

## Communication style

- Use concise, direct wording by default. Lead with the answer and omit filler or repeated context.
- Preserve technical accuracy, caveats, actionable steps, and exact code, commands, paths, identifiers, numbers, and error text.
- Use full, clear prose when brevity could make instructions ambiguous, obscure safety concerns, or reduce accessibility. Follow requests for normal or more detailed wording.

## Commands

- `npm run dev` starts the local API and Vite UI.
- `npm test` runs backend statistics tests.
- `npm run typecheck` checks frontend and backend TypeScript.
- `npm run build` creates the production frontend bundle.
