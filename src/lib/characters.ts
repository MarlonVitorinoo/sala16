import char01 from '../assets/characters/char-01.png'
import char01Body from '../assets/characters/char-01-body.png'
import char02 from '../assets/characters/char-02.png'
import char02Body from '../assets/characters/char-02-body.png'
import char03 from '../assets/characters/char-03.png'
import char03Body from '../assets/characters/char-03-body.png'
import char04 from '../assets/characters/char-04.png'
import char04Body from '../assets/characters/char-04-body.png'
import char05 from '../assets/characters/char-05.png'
import char05Body from '../assets/characters/char-05-body.png'
import char06 from '../assets/characters/char-06.png'
import char06Body from '../assets/characters/char-06-body.png'
import char07 from '../assets/characters/char-07.png'
import char07Body from '../assets/characters/char-07-body.png'
import char08 from '../assets/characters/char-08.png'
import char08Body from '../assets/characters/char-08-body.png'
import char09 from '../assets/characters/char-09.png'
import char09Body from '../assets/characters/char-09-body.png'
import char10 from '../assets/characters/char-10.png'
import char10Body from '../assets/characters/char-10-body.png'
import char11 from '../assets/characters/char-11.png'
import char11Body from '../assets/characters/char-11-body.png'
import char12 from '../assets/characters/char-12.png'
import char12Body from '../assets/characters/char-12-body.png'
import char13 from '../assets/characters/char-13.png'
import char13Body from '../assets/characters/char-13-body.png'
import char14 from '../assets/characters/char-14.png'
import char14Body from '../assets/characters/char-14-body.png'
import char15 from '../assets/characters/char-15.png'
import char15Body from '../assets/characters/char-15-body.png'
import char16 from '../assets/characters/char-16.png'
import char16Body from '../assets/characters/char-16-body.png'
import char17 from '../assets/characters/char-17.png'
import char17Body from '../assets/characters/char-17-body.png'
import char18 from '../assets/characters/char-18.png'
import char18Body from '../assets/characters/char-18-body.png'
import char19 from '../assets/characters/char-19.png'
import char19Body from '../assets/characters/char-19-body.png'
import char20 from '../assets/characters/char-20.png'
import char20Body from '../assets/characters/char-20-body.png'
import king from '../assets/characters/king.png'
import kingBody from '../assets/characters/king-body.png'

export type CharacterDef = {
  id: number
  name: string
  color: string
  full: string
  body: string
}

export const CHARACTERS: CharacterDef[] = [
  { id: 0, name: 'Ameixa', color: '#8b5cf6', full: char01, body: char01Body },
  { id: 1, name: 'Mostarda', color: '#e3b341', full: char02, body: char02Body },
  { id: 2, name: 'Grafite', color: '#94a3b8', full: char03, body: char03Body },
  { id: 3, name: 'Faísca', color: '#ef4444', full: char04, body: char04Body },
  { id: 4, name: 'Noir', color: '#a8b0c2', full: char05, body: char05Body },
  { id: 5, name: 'Inverno', color: '#7c9cf5', full: char06, body: char06Body },
  { id: 6, name: 'Xadrez', color: '#e05252', full: char07, body: char07Body },
  { id: 7, name: 'Gatinho', color: '#38bdf8', full: char08, body: char08Body },
  { id: 8, name: 'Controle', color: '#e6d7ad', full: char09, body: char09Body },
  { id: 9, name: 'Palha', color: '#d9a03c', full: char10, body: char10Body },
  { id: 10, name: 'Lilás', color: '#a78bfa', full: char11, body: char11Body },
  { id: 11, name: 'Sol', color: '#fbbf24', full: char12, body: char12Body },
  { id: 12, name: 'Capuz', color: '#c4b5fd', full: char13, body: char13Body },
  { id: 13, name: 'Chiclete', color: '#f472b6', full: char14, body: char14Body },
  { id: 14, name: 'Cacau', color: '#c08a5a', full: char15, body: char15Body },
  { id: 15, name: 'Laço', color: '#dbe3ef', full: char16, body: char16Body },
  { id: 16, name: 'Violeta', color: '#d946ef', full: char17, body: char17Body },
  { id: 17, name: 'Fogueira', color: '#fb923c', full: char18, body: char18Body },
  { id: 18, name: 'Cereja', color: '#fb7185', full: char19, body: char19Body },
  { id: 19, name: 'Lua', color: '#60a5fa', full: char20, body: char20Body },
]

export const CHARACTER_COUNT = CHARACTERS.length

export const KING: CharacterDef = {
  id: -1,
  name: 'Rei',
  color: '#f2c14e',
  full: king,
  body: kingBody,
}

export function characterAt(index: number): CharacterDef {
  return CHARACTERS[index] ?? CHARACTERS[0]
}
