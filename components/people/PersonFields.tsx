import { Field, Select, TextInput } from '@/components/ui/field'
import { ROLE_HELP, ROLE_LABELS, TEAM_LABELS, type RoleKey, type TeamKey } from '@/components/shell/roles'

export interface PersonValues {
  name: string
  role: RoleKey
  team: TeamKey
}

export default function PersonFields({
  values,
  onChange,
  roleLocked,
}: {
  values: PersonValues
  onChange: (values: PersonValues) => void
  roleLocked?: string
}) {
  return (
    <>
      <Field label="Name" hint="Filled in from Google when they sign in.">
        {(id, hint) => (
          <TextInput
            id={id}
            aria-describedby={hint}
            value={values.name}
            onChange={(e) => onChange({ ...values, name: e.target.value })}
            maxLength={120}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Team">
          {(id) => (
            <Select
              id={id}
              value={values.team}
              onChange={(e) => onChange({ ...values, team: e.target.value as TeamKey })}
            >
              {(Object.keys(TEAM_LABELS) as TeamKey[]).map((t) => (
                <option key={t} value={t}>
                  {TEAM_LABELS[t]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Access" hint={roleLocked ?? ROLE_HELP[values.role]}>
          {(id, hint) => (
            <Select
              id={id}
              aria-describedby={hint}
              value={values.role}
              disabled={!!roleLocked}
              onChange={(e) => onChange({ ...values, role: e.target.value as RoleKey })}
            >
              {(Object.keys(ROLE_LABELS) as RoleKey[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
    </>
  )
}
