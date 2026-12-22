import { useEffect, useState } from 'react'
import { Download, Loader2, Share2, X } from 'lucide-react'
import { canvasToBlob, downloadBlob, renderShareImage, shareOrDownload, type ShareImageInput } from '../lib/shareImage'

/** Preview of the transparent story image, with Save and Share. */
export default function ShareImageDialog({ input, fileName, onClose }: { input: ShareImageInput; fileName: string; onClose: () => void }) {
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const canShare = typeof navigator !== 'undefined' && 'canShare' in navigator

  useEffect(() => {
    let live = true
    let made: string | null = null
    renderShareImage(input)
      .then(canvasToBlob)
      .then((b) => {
        if (!live) return
        made = URL.createObjectURL(b)
        setBlob(b)
        setUrl(made)
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [input])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/60 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label="Share image">
      <div className="card flex max-h-full w-full max-w-sm flex-col gap-4 p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">Share image</h2>
            <p className="text-xs text-ink-3">Transparent PNG · 1080 × 1920 · place it on your photo</p>
          </div>
          <button className="btn px-2" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        {/* Checkerboard shows which parts are transparent */}
        <div
          className="flex min-h-0 items-center justify-center overflow-hidden rounded-xl"
          style={{ backgroundColor: '#6b7a8f', backgroundImage: 'linear-gradient(45deg,#5b687b 25%,transparent 25%),linear-gradient(-45deg,#5b687b 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#5b687b 75%),linear-gradient(-45deg,transparent 75%,#5b687b 75%)', backgroundSize: '24px 24px', backgroundPosition: '0 0,0 12px,12px -12px,-12px 0' }}
        >
          {url ? (
            <img src={url} alt="Share image preview" className="max-h-[60vh] w-auto" />
          ) : error ? (
            <p className="p-8 text-sm text-white">Couldn't create the image: {error}</p>
          ) : (
            <div className="flex h-[50vh] items-center text-white">
              <Loader2 className="animate-spin" />
            </div>
          )}
        </div>
        <div className="flex gap-2">
          <button className="btn flex-1 justify-center" disabled={!blob} onClick={() => blob && downloadBlob(blob, fileName)}>
            <Download size={15} /> Save PNG
          </button>
          {canShare && (
            <button
              className="btn btn-primary flex-1 justify-center"
              disabled={!blob}
              onClick={async () => {
                if (!blob) return
                const r = await shareOrDownload(blob, fileName, input.activity.name)
                setNote(r === 'downloaded' ? "Sharing isn't available here, so the PNG was downloaded." : null)
              }}
            >
              <Share2 size={15} /> Share
            </button>
          )}
        </div>
        {note && <p className="text-xs text-ink-3">{note}</p>}
      </div>
    </div>
  )
}
