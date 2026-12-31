import type { DiscoveryCursor, PaaTournament } from '../types.js'
import {
  CURRENT_USER_QUERY,
  ownerTournamentsQuery,
} from './queries.js'
import { requestStartggGraphQL } from './client.js'
import {
  currentUtcYear,
  utcYearFromUnixSeconds,
  utcYearStartUnixSeconds,
} from '../../src/shared/utils/time.js'

const PAGE_SIZE = 100
const PAA_OWNER_SLUG_PREFIX = /^tournament\/por-gua-abaixo-\d+-/i

interface CurrentUserResponse {
  currentUser: { id: string } | null
}

interface OwnerTournamentPage {
  tournaments: {
    nodes: PaaTournament[] | null
  } | null
}

export function getPaaTournamentTimeFilters(year: number): Array<'past' | 'upcoming'> {
  const currentYear = currentUtcYear()
  return year < currentYear
    ? ['past']
    : year > currentYear
      ? ['upcoming']
      : ['past', 'upcoming']
}

export async function getPaaTournamentsForYear(
  year: number,
  options: {
    cursor?: DiscoveryCursor
    timeFilters?: Array<'past' | 'upcoming'>
    onPage?: (tournaments: PaaTournament[], nextCursor: DiscoveryCursor) => void | Promise<void>
  } = {},
): Promise<PaaTournament[]> {
  const userData = await requestStartggGraphQL<CurrentUserResponse>(CURRENT_USER_QUERY, {})
  const ownerId = userData.currentUser?.id
  if (!ownerId) {
    throw new Error('start.gg did not return the API token owner.')
  }

  const timeFilters = options.timeFilters ?? getPaaTournamentTimeFilters(year)
  const cursor = options.cursor ?? { filterIndex: 0, page: 1 }
  const afterDate = utcYearStartUnixSeconds(year) - 1
  const beforeDate = utcYearStartUnixSeconds(year + 1) + 1
  const tournaments = new Map<string, PaaTournament>()

  for (let filterIndex = cursor.filterIndex; filterIndex < timeFilters.length; filterIndex += 1) {
    const timeFilter = timeFilters[filterIndex]
    if (!timeFilter) continue
    const firstPage = filterIndex === cursor.filterIndex ? cursor.page : 1
    for (let page = firstPage; ; page += 1) {
      const data = await requestStartggGraphQL<OwnerTournamentPage>(ownerTournamentsQuery(timeFilter), {
        ownerId,
        page,
        perPage: PAGE_SIZE,
        afterDate,
        beforeDate,
      })
      const nodes = data.tournaments?.nodes
      if (!nodes) {
        throw new Error('start.gg did not return the API token owner tournament list.')
      }
      const matchingPage: PaaTournament[] = []
      for (const tournament of nodes) {
        if (!PAA_OWNER_SLUG_PREFIX.test(tournament.slug)) continue
        if (
          tournament.startAt !== null
          && utcYearFromUnixSeconds(tournament.startAt) === year
        ) {
          tournaments.set(tournament.id, tournament)
          matchingPage.push(tournament)
        }
      }
      const nextCursor = nodes.length < PAGE_SIZE
        ? { filterIndex: filterIndex + 1, page: 1 }
        : { filterIndex, page: page + 1 }
      await options.onPage?.(matchingPage, nextCursor)
      if (nodes.length < PAGE_SIZE) break
    }
  }

  if (timeFilters.length === 0) {
    await options.onPage?.([], { filterIndex: 0, page: 1 })
  } else if (cursor.filterIndex >= timeFilters.length) {
    await options.onPage?.([], cursor)
  }

  return [...tournaments.values()].sort((left, right) =>
    (left.startAt ?? 0) - (right.startAt ?? 0) || left.name.localeCompare(right.name),
  )
}
