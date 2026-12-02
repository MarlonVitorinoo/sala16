import { describe, expect, it } from 'vitest'
import { isCompleteRoomId, parseRoomInput } from '../src/lib/ids'

const BASE = 'WXDH98U7'
const HOST = 'IrTf4zEVtXxUSBK1sZOwp7'
const ROOM = `${BASE}~${HOST}`

describe('parseRoomInput', () => {
  it('extrai o código de uma URL completa', () => {
    expect(parseRoomInput(`https://marlonvitorinoo.github.io/sala16/#/sala/${ROOM}`)).toBe(ROOM)
  })

  it('extrai o código de um hash', () => {
    expect(parseRoomInput(`#/sala/${ROOM}`)).toBe(ROOM)
  })

  it('mantém um código cru', () => {
    expect(parseRoomInput(ROOM)).toBe(ROOM)
  })

  it('remove espaços em volta do código e do separador', () => {
    expect(parseRoomInput(`  ${BASE} ~ ${HOST}  `)).toBe(ROOM)
  })

  it('normaliza o separador "-"', () => {
    expect(parseRoomInput(`${BASE}-${HOST}`)).toBe(ROOM)
  })

  it('normaliza o separador de espaço', () => {
    expect(parseRoomInput(`${BASE} ${HOST}`)).toBe(ROOM)
  })

  it('normaliza a base para maiúsculas e preserva o case do host', () => {
    expect(parseRoomInput(`${BASE.toLowerCase()}~${HOST}`)).toBe(ROOM)
    expect(parseRoomInput(`${BASE.toLowerCase()} - ${HOST}`)).toBe(ROOM)
  })

  it('retorna apenas a base quando falta o sufixo do host', () => {
    expect(parseRoomInput(` ${BASE.toLowerCase()} `)).toBe(BASE)
  })

  it('aceita URL com o ~ escapado', () => {
    expect(parseRoomInput(`https://x.test/#/sala/${BASE}%7E${HOST}`)).toBe(ROOM)
  })

  it('retorna null para entrada vazia', () => {
    expect(parseRoomInput('')).toBeNull()
    expect(parseRoomInput('   ')).toBeNull()
  })

  it('retorna null para lixo', () => {
    expect(parseRoomInput('não é um código')).toBeNull()
    expect(parseRoomInput('!!!')).toBeNull()
    expect(parseRoomInput('ABC~DEF')).toBeNull()
    expect(parseRoomInput(`${ROOM} extra`)).toBeNull()
  })

  it('retorna null para URL sem o caminho da sala', () => {
    expect(parseRoomInput('https://marlonvitorinoo.github.io/sala16/')).toBeNull()
  })
})

describe('isCompleteRoomId', () => {
  it('aceita um código completo com host de 22 caracteres', () => {
    expect(isCompleteRoomId(ROOM)).toBe(true)
  })

  it('aceita hosts entre 10 e 30 caracteres', () => {
    expect(isCompleteRoomId(`ABCD2345~${'a'.repeat(10)}`)).toBe(true)
    expect(isCompleteRoomId(`ABCD2345~${'a'.repeat(30)}`)).toBe(true)
  })

  it('rejeita host fora da faixa de 10 a 30 caracteres', () => {
    expect(isCompleteRoomId(`ABCD2345~${'a'.repeat(9)}`)).toBe(false)
    expect(isCompleteRoomId(`ABCD2345~${'a'.repeat(31)}`)).toBe(false)
  })

  it('rejeita código sem a chave do host', () => {
    expect(isCompleteRoomId(BASE)).toBe(false)
    expect(isCompleteRoomId(`${BASE}~`)).toBe(false)
  })

  it('rejeita lixo', () => {
    expect(isCompleteRoomId('')).toBe(false)
    expect(isCompleteRoomId('ABCD2345~chave com espaço')).toBe(false)
  })
})
