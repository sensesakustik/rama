import { createHmac, randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { checkSignIn } from '@/lib/auth'
import { normalizeEmail } from '@/lib/config'
import { prisma } from '@/lib/db'
import { devLoginEnabled } from '@/lib/dev-login'

// Development only: signs in as a person on the People list, with the same access check as Google sign-in.
export async function GET(request: Request) {
  if (!devLoginEnabled()) return new NextResponse('Not found', { status: 404 })
  const url = new URL(request.url)
  const email = normalizeEmail(url.searchParams.get('email') ?? '')
  const refusal = await checkSignIn(email)
  if (refusal) return NextResponse.redirect(new URL(`/login?error=${refusal}`, url))

  const member = await prisma.member.findUniqueOrThrow({ where: { email } })
  const name = member.name || email.split('@')[0]
  const user = await prisma.user.upsert({
    where: { email },
    create: { id: randomBytes(12).toString('hex'), email, name, emailVerified: true },
    update: {},
  })
  const token = randomBytes(24).toString('hex')
  await prisma.session.create({
    data: { id: randomBytes(12).toString('hex'), token, userId: user.id, expiresAt: new Date(Date.now() + 7 * 864e5) },
  })
  await prisma.member.update({ where: { id: member.id }, data: { lastSignInAt: new Date() } })

  // Same signed cookie Better Auth sets: "<token>.<HMAC-SHA256 of token, base64>".
  const signature = createHmac('sha256', process.env.BETTER_AUTH_SECRET ?? '')
    .update(token)
    .digest('base64')
  const response = NextResponse.redirect(new URL('/', url))
  response.cookies.set('rama.session_token', `${token}.${signature}`, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 86400,
  })
  return response
}
