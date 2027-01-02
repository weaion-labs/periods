import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

export interface ConfirmOptions {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>

const ConfirmContext = createContext<ConfirmFn | null>(null)

export function useConfirm() {
  const confirm = useContext(ConfirmContext)
  if (!confirm) throw new Error('useConfirm must be used inside ConfirmProvider')
  return confirm
}

interface PendingConfirm {
  options: ConfirmOptions
  resolve: (ok: boolean) => void
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null)
  const cancelRef = useRef<HTMLButtonElement | null>(null)
  const returnFocus = useRef<HTMLElement | null>(null)

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setPending((prev) => {
        prev?.resolve(false)
        return { options, resolve }
      })
    })
  }, [])

  const close = useCallback((ok: boolean) => {
    setPending((prev) => {
      prev?.resolve(ok)
      return null
    })
  }, [])

  useEffect(() => {
    if (!pending) return
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const id = window.setTimeout(() => cancelRef.current?.focus(), 0)
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(id)
      window.removeEventListener('keydown', onKeyDown)
      returnFocus.current?.focus?.()
    }
  }, [pending, close])

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-[var(--scrim)]" onClick={() => close(false)} aria-hidden="true" />
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="periods-confirm-title"
            aria-describedby="periods-confirm-message"
            className="relative z-10 w-full max-w-md rule shadow-hard-lg bg-[var(--paper-bright)]"
          >
            <div className="px-5 py-4 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)]">
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[var(--tangerine)]">
                {pending.options.danger ? 'Confirm delete' : 'Confirm'}
              </div>
              <h2 id="periods-confirm-title" className="font-display text-lg mt-1">
                {pending.options.title}
              </h2>
            </div>
            <div className="px-5 py-4 text-[13px] leading-relaxed text-[var(--ink-2)] whitespace-pre-wrap">
              <p id="periods-confirm-message">{pending.options.message}</p>
            </div>
            <div className="px-5 pb-5 flex items-center justify-end gap-2">
              <button ref={cancelRef} type="button" className="btn btn-ghost" onClick={() => close(false)}>
                {pending.options.cancelLabel || 'Cancel'}
              </button>
              <button
                type="button"
                className={pending.options.danger ? 'btn btn-block' : 'btn btn-acid'}
                onClick={() => close(true)}
              >
                {pending.options.confirmLabel || 'Continue'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  )
}
