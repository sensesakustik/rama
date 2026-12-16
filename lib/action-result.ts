import 'server-only'

import { EstimateError } from './engine/types.ts'
import { AccessError } from './session'

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string; conflict?: boolean }

/** Runs an action body; problems meant for the user come back as { ok: false, error }. */
export async function runAction<R extends { ok: boolean }>(
  fn: () => Promise<R>,
): Promise<R | { ok: false; error: string }> {
  try {
    return await fn()
  } catch (err) {
    if (err instanceof AccessError || err instanceof EstimateError) return { ok: false, error: err.message }
    console.error(err)
    return {
      ok: false,
      error: 'Something went wrong on the server. Try again, and tell your admin if it keeps happening.',
    }
  }
}
