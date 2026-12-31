import { expect, test } from 'bun:test'
import { buildMediaElement, checkFinalSize, checkMediaFile, createMediaId, getMediaKind, listMediaIds, mediaIdPattern } from '../src/media/media-files'

test('the kind comes from the type, or from the name when there is no type', () => {
	expect(getMediaKind({ name: 'a.bin', type: 'image/png', size: 1 })).toBe('image')
	expect(getMediaKind({ name: 'clip.MOV', type: '', size: 1 })).toBe('video')
	expect(getMediaKind({ name: 'song.m4a', type: '', size: 1 })).toBe('audio')
	expect(getMediaKind({ name: 'notes.pdf', type: 'application/pdf', size: 1 })).toBeUndefined()
})

test('big videos are taken in to be shrunk, and other kinds are turned away', () => {
	expect(checkMediaFile({ name: 'big.mp4', type: 'video/mp4', size: 400 * 1024 * 1024 }).isOk).toBe(true)
	expect(checkMediaFile({ name: 'huge.mp4', type: 'video/mp4', size: 3 * 1024 * 1024 * 1024 }).isOk).toBe(false)
	expect(checkMediaFile({ name: 'doc.pdf', type: 'application/pdf', size: 10 }).isOk).toBe(false)
})

test('a file still over 50 MB after shrinking is turned away', () => {
	expect(checkFinalSize({ name: 'big.mp4', type: 'video/mp4', size: 51 * 1024 * 1024 })).not.toBe('')
	expect(checkFinalSize({ name: 'ok.mp4', type: 'video/mp4', size: 50 * 1024 * 1024 })).toBe('')
})

test('the note body names a file and never holds it', () => {
	const mediaId = createMediaId()
	expect(mediaIdPattern.test(mediaId)).toBe(true)
	const element = buildMediaElement({ mediaId, kind: 'image', type: 'image/png', name: 'a "quoted" <name>.png' })
	const html = element.outerHTML
	expect(html.startsWith('<lexicon-media')).toBe(true)
	expect(html).toContain(`data-id="${mediaId}"`)
	const template = document.createElement('template')
	template.innerHTML = html
	expect(template.content.children.length).toBe(1)
	expect(template.content.firstElementChild?.getAttribute('data-name')).toBe('a "quoted" <name>.png')
	expect(listMediaIds(`<p>hi</p>${html}${html}`)).toEqual([mediaId])
})

test('photos fit 1080 on their longest side and videos fit 1080p', async () => {
	const { fitInside, fitVideo } = await import('../src/media/media-shrink')
	expect(fitInside(4032, 3024, 1080)).toEqual({ width: 1080, height: 810 })
	expect(fitInside(3024, 4032, 1080)).toEqual({ width: 810, height: 1080 })
	expect(fitInside(800, 600, 1080)).toEqual({ width: 800, height: 600 })
	expect(fitVideo(3840, 2160)).toEqual({ width: 1920, height: 1080, isSmaller: true })
	expect(fitVideo(1080, 1920)).toEqual({ width: 1080, height: 1920, isSmaller: false })
	expect(fitVideo(2160, 3840)).toEqual({ width: 1080, height: 1920, isSmaller: true })
})
