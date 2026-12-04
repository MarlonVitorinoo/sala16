import { describe, expect, it } from 'vitest'
import { DOWNLOADS } from '../src/lib/downloads'

describe('DOWNLOADS', () => {
  it('aponta para os binários publicados', () => {
    expect(DOWNLOADS.setup).toBe(
      'https://github.com/MarlonVitorinoo/sala16-desktop/releases/latest/download/Sala16-Setup.exe',
    )
    expect(DOWNLOADS.portable).toBe(
      'https://github.com/MarlonVitorinoo/sala16-desktop/releases/latest/download/Sala16-Portable.exe',
    )
    expect(DOWNLOADS.apk).toBe(
      'https://github.com/MarlonVitorinoo/sala16/releases/download/android-v1.6/Sala16-1.6.apk',
    )
    expect(DOWNLOADS.releases).toBe(
      'https://github.com/MarlonVitorinoo/sala16-desktop/releases/latest',
    )
  })
})
