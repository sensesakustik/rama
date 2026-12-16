import 'server-only'

/**
 * Local "sign in as" for development without Google credentials. On only under `next dev` with
 * RAMA_DEV_LOGIN=1; a production build never enables it, whatever the settings say.
 */
export function devLoginEnabled(): boolean {
  return process.env.NODE_ENV === 'development' && process.env.RAMA_DEV_LOGIN === '1'
}
