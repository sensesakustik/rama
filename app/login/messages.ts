/** What the login page says for each reason a Google sign-in can come back refused. */
export function signInMessage(code: string | undefined, domain: string): string | null {
  if (!code) return null
  switch (code) {
    case 'wrong_domain':
      return `Use your @${domain} Google account. Personal Gmail and other accounts can’t sign in to RAMA.`
    case 'not_invited':
      return 'Your account doesn’t have access to RAMA yet. Ask your RAMA Super Admin to add you, then sign in again.'
    case 'suspended':
      return 'Your access to RAMA has been suspended. Contact your RAMA Super Admin.'
    case 'access_denied':
      return 'Sign-in was cancelled.'
    default:
      return 'Sign-in didn’t work. Try again, and tell your RAMA Super Admin if it keeps happening.'
  }
}
