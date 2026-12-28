import { ShieldHalf, FlaskConical, Archive, BarChart3, CircleUserRound, MessageSquareHeart, ShieldCheck, Users, Bot, Camera, FileSpreadsheet, FormInput, HardDriveDownload, HelpCircle, History, Home, Inbox, LayoutTemplate, Settings, Smartphone, Stethoscope, Workflow, FolderKanban, Languages, Files } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export interface NavItem { to: string; key: string; icon: LucideIcon; end?: boolean; adminOnly?: boolean }
/** `id` names the group in translations (navGroup.*) and in the saved open/closed state. */
export const NAV_GROUPS: { id: string; items: NavItem[] }[] = [
  { id: 'workspace', items: [
    { to: '/app', key: 'home', icon: Home, end: true },
    { to: '/app/workspace', key: 'workspace', icon: FolderKanban },
    { to: '/app/files', key: 'files', icon: FileSpreadsheet },
    { to: '/app/forms', key: 'forms', icon: FormInput },
    { to: '/app/templates', key: 'templates', icon: LayoutTemplate },
  ] },
  { id: 'capture', items: [
    { to: '/app/inbox', key: 'inbox', icon: Inbox },
    { to: '/app/assistant', key: 'assistant', icon: Bot },
    { to: '/app/capture', key: 'capture', icon: Camera },
    { to: '/app/automations', key: 'automations', icon: Workflow },
    { to: '/app/doctor', key: 'doctor', icon: Stethoscope },
    { to: '/app/analytics', key: 'analytics', icon: BarChart3 },
    { to: '/app/pdf', key: 'pdf', icon: Files },
    { to: '/app/translator', key: 'translator', icon: Languages },
  ] },
  { id: 'safety', items: [
    { to: '/app/guardian', key: 'guardian', icon: ShieldHalf },
    { to: '/app/devices', key: 'devices', icon: Smartphone },
    { to: '/app/history', key: 'history', icon: History },
    { to: '/app/backups', key: 'backups', icon: HardDriveDownload },
  ] },
  { id: 'community', items: [
    { to: '/app/community', key: 'community', icon: Users },
    { to: '/app/beta', key: 'beta', icon: FlaskConical },
    { to: '/app/feedback', key: 'feedback', icon: MessageSquareHeart },
  ] },
  { id: 'account', items: [
    { to: '/app/account', key: 'account', icon: CircleUserRound },
    { to: '/app/admin', key: 'admin', icon: ShieldCheck, adminOnly: true },
    { to: '/app/settings', key: 'settings', icon: Settings },
    { to: '/app/help', key: 'help', icon: HelpCircle },
  ] },
]
export const ALL_NAV = NAV_GROUPS.flatMap((g) => g.items)
export { Archive }
