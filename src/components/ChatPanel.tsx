import { useEffect, useRef, useState } from 'react'
import type { ChatMessage } from '../types'

type Props = {
  messages: ChatMessage[]
  onSend: (text: string) => void
  onClose: () => void
}

function formatTime(at: number) {
  const date = new Date(at)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export function ChatPanel({ messages, onSend, onClose }: Props) {
  const [text, setText] = useState('')
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const list = listRef.current
    if (!list) return
    list.scrollTop = list.scrollHeight
  }, [messages])

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const clean = text.trim()
    if (!clean) return
    onSend(clean)
    setText('')
  }

  return (
    <aside className="chat-panel panel" aria-label="Chat da sala">
      <header className="panel-head">
        <h2>CHAT DA SALA</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar chat">
          ✕
        </button>
      </header>

      <div className="chat-list" ref={listRef} role="log" aria-live="polite">
        {messages.length === 0 && (
          <p className="chat-empty">
            Ninguém falou nada ainda. Mande um oi para a sala.
          </p>
        )}
        {messages.map((message) => (
          <p key={message.id} className={`chat-line ${message.system ? 'is-system' : ''}`}>
            {!message.system && (
              <span className="chat-name" style={{ color: message.color }}>
                {message.name}
              </span>
            )}
            <span className="chat-text">{message.text}</span>
            {!message.system && <span className="chat-time">{formatTime(message.at)}</span>}
          </p>
        ))}
      </div>

      <form className="chat-form" onSubmit={submit}>
        <input
          className="text-input chat-input"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={200}
          placeholder="Escreva uma mensagem..."
          aria-label="Mensagem"
        />
        <button type="submit" className="pbtn pbtn--gold pbtn--small" disabled={!text.trim()}>
          Enviar
        </button>
      </form>
    </aside>
  )
}
