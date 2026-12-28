import { lazy as reactLazy, Suspense, useEffect, type ComponentType } from 'react'
import { createBrowserRouter, createMemoryRouter, Navigate, RouterProvider } from 'react-router-dom'
import i18n from 'i18next'
import { GlassToaster } from '@/components/liquid-glass/glass-toast'
import { ConfirmHost } from '@/components/shared/Confirm'
import { PromptHost } from '@/components/shared/Prompt'
import { applyDocumentClasses, useUI } from '@/store/ui'
import { requestPersistence } from '@/database/db'
import { Skeleton } from '@/components/shared/ui'

/**
 * Lazy screens that survive a flaky connection: a failed chunk download is retried twice, and if it
 * still fails (often a new version was deployed while the tab was open) the page reloads once.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazy<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return reactLazy(async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        const m = await load()
        sessionStorage.removeItem('sheetease.chunk-reload')
        return m
      } catch (e) {
        if (attempt < 2) { await new Promise((r) => setTimeout(r, 400 * (attempt + 1))); continue }
        if (!sessionStorage.getItem('sheetease.chunk-reload')) { sessionStorage.setItem('sheetease.chunk-reload', '1'); location.reload(); await new Promise(() => {}) }
        throw e
      }
    }
  })
}

const Landing = lazy(() => import('@/pages/Landing'))
const Docs = lazy(() => import('@/pages/Docs'))
const AppLayout = lazy(() => import('@/layouts/AppLayout'))
const Home = lazy(() => import('@/pages/app/Home'))
const Files = lazy(() => import('@/pages/app/Files'))
const Editor = lazy(() => import('@/features/excel/Editor'))
const FormEntry = lazy(() => import('@/features/forms/FormEntry'))
const Forms = lazy(() => import('@/pages/app/Forms'))
const Templates = lazy(() => import('@/pages/app/Templates'))
const Inbox = lazy(() => import('@/pages/app/Inbox'))
const Assistant = lazy(() => import('@/features/ai/Assistant'))
const Capture = lazy(() => import('@/features/photos/Capture'))
const Automations = lazy(() => import('@/features/automation/Automations'))
const Doctor = lazy(() => import('@/features/doctor/Doctor'))
const Analytics = lazy(() => import('@/features/analytics/Analytics'))
const Devices = lazy(() => import('@/pages/app/Devices'))
const History = lazy(() => import('@/pages/app/History'))
const Backups = lazy(() => import('@/features/backups/Backups'))
const Settings = lazy(() => import('@/pages/app/Settings'))
const Help = lazy(() => import('@/pages/app/Help'))
const More = lazy(() => import('@/pages/app/More'))
const Present = lazy(() => import('@/features/excel/Present'))
const Account = lazy(() => import('@/features/account/Account'))
const ResetPassword = lazy(() => import('@/features/account/ResetPassword'))
const Community = lazy(() => import('@/features/community/Community'))
const Feedback = lazy(() => import('@/features/community/Feedback'))
const Beta = lazy(() => import('@/features/community/Beta'))
const Guardian = lazy(() => import('@/pages/app/Guardian'))
const Admin = lazy(() => import('@/features/admin/Admin'))
const RemotePhone = lazy(() => import('@/features/remote/RemotePhone'))
const BillMaker = lazy(() => import('@/features/bills/BillMaker'))
const PdfTools = lazy(() => import('@/features/pdf/PdfTools'))
const Translator = lazy(() => import('@/features/translator/Translator'))

const Fallback = () => (
  <div className="mx-auto w-full max-w-5xl space-y-4 p-8" aria-busy="true" aria-label="Loading">
    <Skeleton className="h-9 w-64" />
    <Skeleton className="h-4 w-96 max-w-full" />
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div>
  </div>
)
const s = (el: React.ReactNode) => <Suspense fallback={<Fallback />}>{el}</Suspense>

const router = (__ARTIFACT__ ? createMemoryRouter : createBrowserRouter)(
  [
    { path: '/', element: s(<Landing />) },
    { path: '/docs/*', element: s(<Docs />) },
    { path: '/present/:id', element: s(<Present />) },
    { path: '/remote', element: s(<RemotePhone />) },
    {
      path: '/app',
      element: s(<AppLayout />),
      children: [
        { index: true, element: s(<Home />) },
        { path: 'workspace', element: s(<Files mode="workspace" />) },
        { path: 'files', element: s(<Files mode="files" />) },
        { path: 'w/:id', element: s(<Editor />) },
        { path: 'w/:id/form', element: s(<FormEntry />) },
        { path: 'w/:id/bill', element: s(<BillMaker />) },
        { path: 'forms', element: s(<Forms />) },
        { path: 'templates', element: s(<Templates />) },
        { path: 'inbox', element: s(<Inbox />) },
        { path: 'assistant', element: s(<Assistant />) },
        { path: 'capture', element: s(<Capture />) },
        { path: 'automations', element: s(<Automations />) },
        { path: 'doctor', element: s(<Doctor />) },
        { path: 'analytics', element: s(<Analytics />) },
        { path: 'devices', element: s(<Devices />) },
        { path: 'history', element: s(<History />) },
        { path: 'backups', element: s(<Backups />) },
        { path: 'settings', element: s(<Settings />) },
        { path: 'help', element: s(<Help />) },
        { path: 'account', element: s(<Account />) },
        { path: 'reset-password', element: s(<ResetPassword />) },
        { path: 'community', element: s(<Community />) },
        { path: 'feedback', element: s(<Feedback />) },
        { path: 'beta', element: s(<Beta />) },
        { path: 'guardian', element: s(<Guardian />) },
        { path: 'admin', element: s(<Admin />) },
        { path: 'pdf', element: s(<PdfTools />) },
        { path: 'translator', element: s(<Translator />) },
        { path: 'more', element: s(<More />) },
        { path: '*', element: <Navigate to="/app" replace /> },
      ],
    },
    { path: '*', element: <Navigate to="/" replace /> },
  ],
  __ARTIFACT__ ? { initialEntries: ['/'] } : { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || undefined },
)

export default function App() {
  const ui = useUI()
  useEffect(() => {
    applyDocumentClasses(ui)
    void i18n.changeLanguage(ui.language)
  }, [ui.theme, ui.perfMode, ui.lightweight, ui.reduceMotion, ui.privacyShield, ui.accessibility, ui.language]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const on = () => applyDocumentClasses(useUI.getState())
    mq.addEventListener('change', on)
    void requestPersistence()
    return () => mq.removeEventListener('change', on)
  }, [])
  return (
    <>
      <RouterProvider router={router} />
      <GlassToaster title="Notifications" side="bottom" align="end" />
      <ConfirmHost />
      <PromptHost />
    </>
  )
}
