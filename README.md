# Por Água Abaixo Tournament Stats

A local React dashboard and Node.js API for importing Por Água Abaixo tournaments from start.gg and summarizing their results.

## Requirements

- Node.js 22 or newer
- A start.gg API token from [Developer Settings](https://start.gg/admin/profile/developer)

## Run locally

1. Install dependencies:

   ```powershell
   npm install
   ```

2. Copy `.env.example` to `.env` and set `STARTGG_API_TOKEN` to your token.
3. Start the local API and dashboard:

   ```powershell
   npm run dev
   ```

4. Open the local URL printed by Vite, usually `http://127.0.0.1:5173`.
5. Paste each tournament URL or slug into **Add a tournament**. Imported data is saved in `data/tournaments.sqlite`.

The API listens on loopback (`127.0.0.1`) and the API token stays on the server. Do not commit `.env` or share your token.

## Statistics definitions

- **Podiums:** entrant placements 1–3, counted once per event. Team entrants count as one event podium.
- **Character usage:** character selections recorded for individual games in start.gg sets; it does not infer picks from registration.
- **Player history:** events in which a player appears as an entrant. This is entry history, not independent proof of attendance.
- **Year:** uses the tournament start date in UTC. “All years” includes every imported tournament, even if its start date is unavailable.

Tournament slugs can be imported again to refresh their cached results. Tournament data can include multiple events, so side events also contribute to these totals.

## Checks

```powershell
npm test
npm run typecheck
npm run build
```
