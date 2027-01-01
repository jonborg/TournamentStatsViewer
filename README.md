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
5. Use **Discover year** to find Por Água Abaixo tournaments created by the start.gg account configured in `STARTGG_API_TOKEN` for the selected year, or paste an individual tournament URL or `paaX` slug into **Add a tournament**. Imported data is saved in `data/tournaments.sqlite`.

The API listens on loopback (`127.0.0.1`) and the API token stays on the server. Do not commit `.env` or share your token.

## Statistics definitions

- **Podiums:** entrant placements 1–3, counted once per event. Team entrants count as one event podium.
- **Dashboard event totals:** event counts and podium finishes include only events whose bracket has started. The Dashboard podium tables show started brackets only.
- **Event categories:** the main category contains events scheduled for 15:00 in Portugal; Amateur Bracket events are categorized as extra even when start.gg reports the same phase time.
- **Event-category player podiums:** the Dashboard leaderboard switches between Torneio Principal and Torneio Extra, listing players with at least one started-bracket win and their 1st-, 2nd-, and 3rd-place finishes, ordered by number of wins.
- **Character usage:** character selections recorded for individual games in start.gg sets; the Characters tab breaks counts into TP (main), TE (extra), and total usage, including player and tournament breakdowns. It does not infer picks from registration.
- **Stage usage:** recorded game stages are counted by TP (main), TE (extra), and total in the Stages tab. Re-sync archived tournaments to import their stage data.
- **Rounds:** the Rounds tab shows top-10 main-event Grand Final rankings: GF participation counts each GF + GF Reset pair once; total GF wins and GF wins that caused a reset exclude reset sets; reset wins and reset wins caused by the player are listed separately. It also shows Game 5 wins, Game 4 wins, head-to-heads, and longest completed sets. Game wins count the winner of the individual game in that game number. Head-to-head records display set wins in listed player order as `X-Y`, ranked by total sets. Set-based rankings ignore DQs. Longest-set duration uses start.gg's set `startedAt` to `completedAt` and flags sets assigned a stream or VOD; the current import does not provide Arena-code or character/stage-submission timestamps. Re-sync archived tournaments to import set and game results.
- **Upsets:** the Upsets tab ranks the top 10 completed, non-DQ double-elimination set upsets, cumulative player/event upset runs, and consecutive Losers-bracket winning runs. `seed_tier(seed)` maps seeds 1–4 to 0–3. For seeds 5 and higher, let `k = floor(log2(seed − 1))` and `midpoint = 2^k + 2^(k−1)`; return `2k` when the seed is at most the midpoint, otherwise `2k + 1`. Upset factor is `max(0, winner seed tier − loser seed tier)`. Runs sum factors from upsets won; team-entrant factors count for each player on the winning entrant. Losers-bracket runs count consecutive completed, non-DQ set wins per player/event, ranked by win count descending and then by PAA tournament edition ascending (earlier edition first). Sets without a confirmed double-elimination format or usable entrant seeds are omitted from upset scores; Losers-bracket runs require a round label identifying the Losers bracket. Re-sync tournaments to import seeds and bracket format.
- **Participations:** players are ranked by distinct tournaments entered. Tournament links use the `#<edition>` label when the PAA edition is available in the slug. Entrant data is not independent proof of attendance.
- **Year:** uses the tournament start date in UTC. “All years” includes every imported tournament, even if its start date is unavailable.

Tournament slugs can be imported again to refresh their cached results, including event start times and bracket progress. Re-import tournaments already in the archive to populate these event-level details. Tournament data can include multiple events, so started side events also contribute to Dashboard event and podium totals.

Discovery uses start.gg's paginated tournament-by-owner query, matches slugs beginning with `tournament/por-gua-abaixo-<number>-`, and filters by tournament start date in UTC. Manual imports continue to accept `paaX` slugs. start.gg's public API lists tournaments created by the token owner; it does not expose Hub membership through the public GraphQL schema.

Discovery runs as a background job and saves its page and tournament progress in SQLite. The dashboard reports progress and any rate-limit wait, and an interrupted job resumes when the API starts again. All start.gg requests are paced to about 60 per minute. HTTP 429 and GraphQL rate-limit responses are retried indefinitely, honoring `Retry-After` when supplied and otherwise using capped exponential backoff. Other API errors are reported rather than retried.

## Checks

```powershell
npm test
npm run typecheck
npm run build
```
