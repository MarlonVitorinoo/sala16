const spriteCache = new Map<string, HTMLImageElement>()

/**
 * Shared image cache for canvas sprites. The render loop runs at 60fps and
 * draws the cached element as soon as the browser finishes decoding it.
 */
export function getSprite(src: string): HTMLImageElement {
  const cached = spriteCache.get(src)
  if (cached) return cached
  const image = new Image()
  image.decoding = 'async'
  image.src = src
  spriteCache.set(src, image)
  return image
}
