export const LITE_GAMES: Record<string, string>;
export function rewriteForLite(
  html: string,
  bundle: string,
  gameId: string,
):
  | { html: string; chunks: [string, string][]; skip?: undefined }
  | { skip: string; html?: undefined; chunks?: undefined };
export function buildLiteBundle(
  lobbyDir: string,
  env?: Record<string, string | undefined>,
): Promise<string>;
