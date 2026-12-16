// Plain-language names for roles and teams, shared by the navigation and the People page.

export const ROLE_LABELS = {
  SUPER_ADMIN: 'Super Admin',
  ESTIMATOR: 'Estimator',
  VIEWER: 'Viewer',
} as const

export const ROLE_HELP = {
  SUPER_ADMIN: 'Everything an Estimator can do, plus managing people and seeing all activity.',
  ESTIMATOR: 'Creates, edits, imports and deletes their projects. Downloads reports.',
  VIEWER: 'Opens projects, sees the estimate and downloads reports. Can’t change anything.',
} as const

export const TEAM_LABELS = {
  DESIGN: 'Design',
  SALES: 'Sales',
  PRODUCTION: 'Production',
  OTHER: 'Other',
} as const

export type RoleKey = keyof typeof ROLE_LABELS
export type TeamKey = keyof typeof TEAM_LABELS
