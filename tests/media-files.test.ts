import { expect, test } from 'bun:test'
import { buildMediaElement, checkMediaFile, createMediaId, getMediaKind, listMediaIds, mediaIdPattern } from '../src/media/media-files'

test('the kind comes from the type, or from the name when there is no type', () => {
	expect(getMediaKind({ name: 'a.bin', type: 'image/png', size: 1 })).toBe('image')
	expect(getMediaKind({ name: 'clip.MOV', type: '', size: 1 })).toBe('video')
	expect(getMediaKind({ name: 'song.m4a', type: '', size: 1 })).toBe('audio')
	expect(getMediaKind({ name: 'notes.pdf', type: 'application/pdf', size: 1 })).toBeUndefined()
})

test('files over 50 MB and other kinds are turned away', () => {
	expect(checkMediaFile({ name: 'big.mp4', type: 'video/mp4', size: 51 * 1024 * 1024 }).isOk).toBe(false)
	expect(checkMediaFile({ name: 'doc.pdf', type: 'application/pdf', size: 10 }).isOk).toBe(false)
	expect(checkMediaFile({ name: 'ok.mp4', type: 'video/mp4', size: 50 * 1024 * 1024 }).isOk).toBe(true)
})

test('the note body names a file and never holds it', () => {
	const mediaId = createMediaId()
	expect(mediaIdPattern.test(mediaId)).toBe(true)
	const element = buildMediaElement({ mediaId, kind: 'image', type: 'image/png', name: 'a "quoted" <name>.png' })
	const html = element.outerHTML
	expect(html.startsWith('<lexicon-media')).toBe(true)
	expect(html).toContain(`data-id="${mediaId}"`)
	expect(html).not.toContain('<name>')
	expect(listMediaIds(`<p>hi</p>${html}${html}`)).toEqual([mediaId])
})
