import 'server-only'

/** Only Google Workspace accounts of this domain can sign in. */
export function allowedEmailDomain(): string {
  return (process.env.ALLOWED_EMAIL_DOMAIN || 'sensesakustik.com').trim().toLowerCase()
}

/** Emails that are always Super Admins. Set on the server, so no one can promote themselves in the app. */
export function envSuperAdmins(): Set<string> {
  return new Set(
    (process.env.SUPERADMIN_EMAILS || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  )
}

export function isEnvSuperAdmin(email: string): boolean {
  return envSuperAdmins().has(email.trim().toLowerCase())
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}
