export const BROWSER_REVISION_FIELDS: string[] = ['revision'];
export const BROWSER_SESSION_FIELDS: string[] = ['revision', 'challenge', 'generation'];

export function hasBrowserEventFields(parameters: Record<string, Object>, expected: string[]): boolean {
  // Oniro Common Event adds a moduleName string to the Want parameters on delivery.
  const keys = Object.keys(parameters);
  return expected.every((key: string): boolean => keys.includes(key)) &&
    keys.every((key: string): boolean => expected.includes(key) ||
      (key === 'moduleName' && typeof parameters[key] === 'string'));
}
