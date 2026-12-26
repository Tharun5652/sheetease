import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { NAV_GROUPS } from '@/layouts/nav'
import { PageHeader } from '@/components/shared/ui'

export default function More() {
  const { t } = useTranslation()
  return (
    <div>
      <PageHeader title={t('nav.more')} />
      {NAV_GROUPS.map((g) => (
        <section key={g.id} className="mb-6">
          <h2 className="eyebrow mb-2">{t('navGroup.' + g.id)}</h2>
          <div className="panel divide-y divide-line overflow-hidden">
            {g.items.filter((x) => x.to !== '/app').map((x) => (
              <NavLink key={x.to} to={x.to} className="flex h-14 items-center gap-4 px-4 text-[16px] active:bg-fg/5">
                <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary"><x.icon className="size-[18px]" /></span>
                {t('nav.' + x.key)}
              </NavLink>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
