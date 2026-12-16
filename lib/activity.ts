import 'server-only'

import { prisma } from './db'

/** Records one line in the activity log. Never fails the action that called it. */
export async function logActivity(entry: {
  action: string
  summary: string
  actorId?: string | null
  projectId?: string | null
}): Promise<void> {
  try {
    await prisma.activity.create({
      data: {
        action: entry.action,
        summary: entry.summary.slice(0, 500),
        actorId: entry.actorId ?? null,
        projectId: entry.projectId ?? null,
      },
    })
  } catch (err) {
    console.error('Could not write activity log entry', entry.action, err)
  }
}
