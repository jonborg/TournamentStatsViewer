export const TOURNAMENT_QUERY = `
  query TournamentForStats($slug: String!) {
    tournament(slug: $slug) {
      id
      name
      slug
      startAt
      events(limit: 100) {
        id
        name
        startAt
        phaseGroups {
          startAt
          wave {
            startAt
          }
        }
        videogame { name }
      }
    }
  }
`

export const CURRENT_USER_QUERY = `
  query CurrentUserForTournamentDiscovery {
    currentUser {
      id
    }
  }
`

export function ownerTournamentsQuery(timeFilter: 'past' | 'upcoming'): string {
  return `
    query OwnerTournamentsForStats(
      $ownerId: ID!,
      $page: Int!,
      $perPage: Int!,
      $afterDate: Timestamp!,
      $beforeDate: Timestamp!
    ) {
      tournaments(query: {
        page: $page,
        perPage: $perPage,
        filter: {
          ownerId: $ownerId,
          afterDate: $afterDate,
          beforeDate: $beforeDate,
          ${timeFilter}: true
        }
      }) {
        nodes {
          id
          name
          slug
          startAt
        }
      }
    }
  `
}

export const ENTRANTS_QUERY = `
  query EventEntrantsForStats($eventId: ID!, $page: Int!, $perPage: Int!) {
    event(id: $eventId) {
      entrants(query: { page: $page, perPage: $perPage }) {
        nodes {
          id
          name
          initialSeedNum
          standing { placement }
          participants {
            id
            gamerTag
            checkedIn
            verified
            player { id }
          }
        }
      }
    }
  }
`

export const SETS_QUERY = `
  query EventSetsForStats($eventId: ID!, $page: Int!, $perPage: Int!) {
    event(id: $eventId) {
      sets(page: $page, perPage: $perPage) {
        nodes {
          id
          state
          fullRoundText
          displayScore
          winnerId
          startedAt
          completedAt
          vodUrl
          stream { id }
          phaseGroup {
            phase {
              bracketType
            }
          }
          slots {
            entrant { id }
          }
          games {
            id
            orderNum
            winnerId
            stage { id name }
            selections {
              id
              entrant { id }
              character { id name }
            }
          }
        }
      }
    }
  }
`
