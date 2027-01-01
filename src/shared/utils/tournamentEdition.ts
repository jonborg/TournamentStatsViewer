function tournamentEditionFromSlug(slug: string): string | null {
  return slug.match(/(?:^|\/)por-gua-abaixo-(\d+)-/i)?.[1] ?? null
}

export function tournamentEditionNumber(slug: string): number | null {
  const edition = tournamentEditionFromSlug(slug)
  if (edition === null) return null
  const number = Number(edition)
  return Number.isSafeInteger(number) ? number : null
}

export function tournamentEditionLabel(name: string, slug: string): string {
  const edition = tournamentEditionFromSlug(slug)
  return edition ? `#${edition}` : name
}
