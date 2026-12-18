import { CheckCircle2, Download, Share, SquarePlus } from 'lucide-react'
import { Card } from './ui'
import { useInstall } from '../lib/install'

export default function InstallCard() {
  const { installed, canPrompt, ios, install } = useInstall()
  return (
    <Card title="Install on your phone" subtitle="Opens full-screen from your home screen, like a normal app">
      {installed ? (
        <p className="flex items-center gap-2 text-sm text-[#4ade80]">
          <CheckCircle2 size={16} aria-hidden /> You're using the installed app.
        </p>
      ) : canPrompt ? (
        <button className="btn btn-primary" onClick={install}>
          <Download size={15} aria-hidden /> Install app
        </button>
      ) : ios ? (
        <ol className="flex flex-col gap-2 text-sm text-ink-2">
          <li className="flex items-center gap-2">
            1. Open this page in <b className="text-ink">Safari</b>, then tap <Share size={15} className="text-ink" aria-label="Share" /> <b className="text-ink">Share</b>.
          </li>
          <li className="flex items-center gap-2">
            2. Tap <SquarePlus size={15} className="text-ink" aria-hidden /> <b className="text-ink">Add to Home Screen</b>, then <b className="text-ink">Add</b>.
          </li>
        </ol>
      ) : (
        <ol className="flex flex-col gap-2 text-sm text-ink-2">
          <li>
            <b className="text-ink">Android (Chrome):</b> menu ⋮ → <b className="text-ink">Install app</b> (or "Add to Home screen").
          </li>
          <li>
            <b className="text-ink">iPhone (Safari):</b> Share → <b className="text-ink">Add to Home Screen</b>.
          </li>
          <li>
            <b className="text-ink">Computer (Chrome/Edge):</b> the install icon at the right of the address bar.
          </li>
        </ol>
      )}
      <p className="mt-3 text-xs text-ink-3">The app updates itself and shows your last loaded data when you're offline. It checks Garmin each time you open it and every hour while it's open.</p>
    </Card>
  )
}
