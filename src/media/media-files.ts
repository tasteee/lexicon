import type { MediaKindT } from './media-store'

// The largest file a note keeps, after shrinking. A file
// that's still bigger is turned away with a message
// before anything is saved.
export const maxMediaBytes = 50 * 1024 * 1024
export const maxMediaLabel = '50 MB'

// The largest file the app will try to shrink. Videos and
// long audio usually come out far smaller.
const maxOriginalBytes: Record<MediaKindT, number> = {
	image: 100 * 1024 * 1024,
	video: 2 * 1024 * 1024 * 1024,
	audio: 1024 * 1024 * 1024
}

const maxOriginalLabels: Record<MediaKindT, string> = { image: '100 MB', video: '2 GB', audio: '1 GB' }

// Files go to the server in pieces this big, one stored
// row each. The server's rows hold up to 2 MB.
export const mediaChunkBytes = 1024 * 1024

export const mediaTagName = 'lexicon-media'

export const mediaAccept: Record<MediaKindT, string> = {
	image: 'image/*',
	video: 'video/*',
	audio: 'audio/*'
}

const kindsByExtension: Record<string, MediaKindT> = {
	png: 'image',
	jpg: 'image',
	jpeg: 'image',
	gif: 'image',
	webp: 'image',
	avif: 'image',
	heic: 'image',
	heif: 'image',
	svg: 'image',
	bmp: 'image',
	mp4: 'video',
	m4v: 'video',
	mov: 'video',
	webm: 'video',
	ogv: 'video',
	mkv: 'video',
	mp3: 'audio',
	m4a: 'audio',
	aac: 'audio',
	wav: 'audio',
	flac: 'audio',
	ogg: 'audio',
	oga: 'audio',
	opus: 'audio',
	aif: 'audio',
	aiff: 'audio'
}

type FileLikeT = {
	name: string
	type: string
	size: number
}

// Some phones hand over files with no type, so the name's
// ending is the fallback.
export const getMediaKind = (file: FileLikeT): MediaKindT | undefined => {
	const typeStart = file.type.split('/')[0] ?? ''
	const isKnownType = typeStart === 'image' || typeStart === 'video' || typeStart === 'audio'
	if (isKnownType) return typeStart
	const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
	return kindsByExtension[extension]
}

export type FileCheckT = { isOk: true; kind: MediaKindT } | { isOk: false; message: string }

// Checks a file as it was picked, before shrinking.
export const checkMediaFile = (file: FileLikeT): FileCheckT => {
	const kind = getMediaKind(file)
	if (!kind) return { isOk: false, message: `${file.name} isn't an image, video or audio file` }
	const isTooBig = file.size > maxOriginalBytes[kind]
	if (isTooBig) return { isOk: false, message: `${file.name} is over ${maxOriginalLabels[kind]}, too big to shrink here` }
	return { isOk: true, kind }
}

// Checks a file once it's been shrunk, before it's saved.
export const checkFinalSize = (file: FileLikeT): string => {
	const isTooBig = file.size > maxMediaBytes
	if (isTooBig) return `${file.name} is still over ${maxMediaLabel} after shrinking`
	return ''
}

const idCharacters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

export const createMediaId = (): string => {
	const bytes = crypto.getRandomValues(new Uint8Array(20))
	return [...bytes].map((byte) => idCharacters[byte % idCharacters.length]).join('')
}

export const mediaIdPattern = /^[A-Za-z0-9_-]{8,64}$/

type MediaTagInputT = {
	mediaId: string
	kind: MediaKindT
	type: string
	name: string
}

// What the note body holds for a file: a name tag, never
// the file itself.
export const buildMediaElement = (input: MediaTagInputT): HTMLElement => {
	const element = document.createElement(mediaTagName)
	element.setAttribute('class', 'embed isMedia')
	element.setAttribute('contenteditable', 'false')
	element.setAttribute('data-id', input.mediaId)
	element.setAttribute('data-kind', input.kind)
	element.setAttribute('data-type', input.type)
	element.setAttribute('data-name', input.name)
	return element
}

// The ids of every file a note body shows.
export const listMediaIds = (bodyHtml: string): string[] => {
	const template = document.createElement('template')
	template.innerHTML = bodyHtml
	const elements = [...template.content.querySelectorAll(mediaTagName)]
	const ids = elements.map((element) => element.getAttribute('data-id') ?? '')
	return [...new Set(ids.filter((id) => mediaIdPattern.test(id)))]
}
