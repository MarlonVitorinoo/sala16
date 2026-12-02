import type { Toast } from '../types'

type Props = {
  toasts: Toast[]
  onDismiss: (id: string) => void
}

export function Toasts({ toasts, onDismiss }: Props) {
  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <button
          key={toast.id}
          type="button"
          className={`toast toast--${toast.tone}`}
          onClick={() => onDismiss(toast.id)}
          title="Fechar aviso"
        >
          {toast.text}
        </button>
      ))}
    </div>
  )
}
