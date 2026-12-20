import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/shared/ui'
import { FaqAccordion, LIMITS, SHORTCUTS } from '../helpContent'

export default function Help() {
  return (
    <div className="max-w-4xl">
      <PageHeader eyebrow="Help centre" title="How can we help?" subtitle={<>Read the <Link to="/docs" className="text-accent underline-offset-4 hover:underline">full guide</Link>, or find a quick answer below.</>} />
      <section className="relative mb-8 overflow-hidden rounded-[28px] bg-[#790B13] p-6 md:p-8">
        <div aria-hidden className="absolute -top-20 -right-10 size-72 rounded-full bg-[#A83B43] blur-3xl" />
        <div className="relative"><FaqAccordion /></div>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="panel p-5">
          <h2 className="mb-3 font-semibold">Keyboard shortcuts</h2>
          <dl className="space-y-2 text-[14px]">{SHORTCUTS.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="font-mono text-[12.5px] text-accent">{k}</dt><dd className="text-right text-muted">{v}</dd></div>)}</dl>
        </section>
        <section className="panel p-5">
          <h2 className="mb-3 font-semibold">Known limitations</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-[13.5px] text-muted">{LIMITS.map((l) => <li key={l}>{l}</li>)}</ul>
        </section>
      </div>
    </div>
  )
}
