export function tournamentEditionLabel(name: string, slug: string): string {
  const edition = slug.match(/(?:^|\/)por-gua-abaixo-(\d+)-/i)?.[1]
  return edition ? `#${edition}` : name
}
