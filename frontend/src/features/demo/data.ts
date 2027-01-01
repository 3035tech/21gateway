export type DemoRow = {
  id: string
  name: string
  detail: string
  scheduledAt: string
  company: string
  status: string
  date: string
  companyAccess?: string[]
  providerTokenConfigured?: boolean
}
export type Section =
  | 'companies'
  | 'users'
  | 'credentials'
  | 'messages'
  | 'schedules'
  | 'callbacks'
  | 'audit'
export const sections: Record<
  Section,
  {
    title: string
    description: string
    entity?: string
    first: string
    second: string
  }
> = {
  companies: {
    title: 'nav.companies',
    description: 'demo.sections.companies',
    entity: 'companies',
    first: 'common.company',
    second: 'common.reference',
  },
  users: {
    title: 'nav.users',
    description: 'demo.sections.users',
    entity: 'users',
    first: 'common.name',
    second: 'common.email',
  },
  credentials: {
    title: 'nav.credentials',
    description: 'demo.sections.credentials',
    entity: 'credentials',
    first: 'common.apiUsername',
    second: 'demo.callback',
  },
  messages: {
    title: 'nav.messages',
    description: 'demo.sections.messages',
    first: 'common.messageId',
    second: 'common.destination',
  },
  schedules: {
    title: 'nav.schedules',
    description: 'demo.sections.schedules',
    first: 'common.messageId',
    second: 'schedules.scheduledFor',
  },
  callbacks: {
    title: 'nav.callbacks',
    description: 'demo.sections.callbacks',
    first: 'common.messageId',
    second: 'demo.callbackDestination',
  },
  audit: {
    title: 'nav.audit',
    description: 'demo.sections.audit',
    first: 'audit.actor',
    second: 'audit.action',
  },
}
const companies = [
  'Horizonte Saúde',
  'Vértice Logística',
  'Nexo Educação',
  'Aurora Varejo',
  'Portal Serviços',
  'Conecta Tecnologia',
]
export const initialRows: Record<Section, DemoRow[]> = Object.fromEntries(
  Object.keys(sections).map((key) => [
    key,
    Array.from(
      {
        length:
          key === 'messages'
            ? 64
            : key === 'callbacks'
              ? 32
              : key === 'schedules'
                ? 36
                : 14,
      },
      (_, i) => {
        const company = companies[i % companies.length]
        const status =
          key === 'messages'
            ? ['accepted', 'accepted', 'rejected', 'unknown'][i % 4]
            : key === 'schedules'
              ? i >= 24
                ? 'queued'
                : ['queued', 'queued', 'claimed', 'done', 'unknown'][i % 5]
              : key === 'callbacks'
                ? ['delivered', 'delivered', 'pending', 'failed'][i % 4]
                : key === 'audit'
                  ? 'recorded'
                  : i % 5 === 4
                    ? 'blocked'
                    : 'active'
        const name =
          key === 'companies'
            ? `${company}${i >= companies.length ? ` ${i + 1}` : ''}`
            : key === 'users' || key === 'audit'
              ? [
                  'Marina Costa',
                  'Lucas Almeida',
                  'Beatriz Santos',
                  'Pedro Lima',
                ][i % 4] + (i > 3 ? ` ${i + 1}` : '')
              : key === 'credentials'
                ? `integracao_${i + 1}`
                : `SMS-${String(10482 + i)}`
        const detail =
          key === 'companies'
            ? `CLI-${String(i + 1).padStart(3, '0')}`
            : key === 'users'
              ? `usuario${i + 1}@21mobile.example`
              : key === 'credentials' || key === 'callbacks'
                ? `https://cliente${i + 1}.example/notificacoes`
                : key === 'schedules'
                  ? `${String(26 + Math.floor(i / 12)).padStart(2, '0')}/10/2026 ${String(8 + (i % 12)).padStart(2, '0')}:00 · integracao_${(i % 6) + 1}`
                  : key === 'audit'
                    ? [
                        'companyUpdated',
                        'credentialBlocked',
                        'userCreated',
                        'apiPasswordChanged',
                      ][i % 4]
                    : '(11) 9••••-4321'
        return {
          id: `${key}-${i + 1}`,
          name,
          detail,
          scheduledAt:
            key === 'schedules'
              ? `2026-10-${String(26 + Math.floor(i / 12)).padStart(2, '0')}T${String(8 + (i % 12)).padStart(2, '0')}:00:00`
              : '',
          company:
            key === 'users'
              ? i === 3
                ? 'operator'
                : ['admin', 'operator', 'viewer'][i % 3]
              : company,
          companyAccess:
            key === 'users' && (i % 3 !== 0 || i === 3)
              ? i === 1
                ? [company, companies[0]]
                : [company]
              : [],
          status,
          providerTokenConfigured: key === 'companies' && i < companies.length,
          date:
            key === 'schedules'
              ? `${String(25 + Math.floor(i / 12)).padStart(2, '0')}/10/2026 ${String(9 + Math.floor(i / 12)).padStart(2, '0')}:${String(59 - (i % 60)).padStart(2, '0')}`
              : `14/10/2026 ${String(14 - Math.floor(i / 12)).padStart(2, '0')}:${String(59 - (i % 60)).padStart(2, '0')}`,
        }
      },
    ),
  ]),
) as Record<Section, DemoRow[]>
