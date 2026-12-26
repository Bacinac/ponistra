const PACKAGE = 'biz.boskovic.ponistra';
export const onAndroid = /Android/.test(navigator.userAgent);

/** Where a phone that scans the pairing code lands, the code in the fragment, which no server
    and no log sees. */
export function connectPage(code: string): string {
  return `${location.origin}/connect#${encodeURIComponent(code)}`;
}

/** Chrome hands the app the pairing code, or, where the app is not installed, loads the page that
    offers it instead. */
export function connectLink(code: string): string {
  const query = new URLSearchParams({ origin: location.origin, code });
  const back = encodeURIComponent(connectPage(code));
  return `intent://connect?${query}#Intent;scheme=ponistra;package=${PACKAGE};S.browser_fallback_url=${back};end`;
}
