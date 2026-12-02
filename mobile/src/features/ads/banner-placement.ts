export function showsBottomBanner(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, '') || '/';
  return path !== '/search';
}
