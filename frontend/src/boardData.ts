/** The page PONISTRA shows a board in; it holds the board sandboxed and lets it go nowhere. */
export function boardPage(nodeId: string, version?: string | null): string {
  return `/api/nodes/${nodeId}/board${version ? `?version=${version}` : ''}`;
}
