import { getNoteById, notesState } from '../notes/notes-state.svelte'
import { mediaTagName } from './media-files'
import type { MediaRecordT } from './media-store'
import { buildMediaKey } from './media-store'
import { checkCanSyncMedia, findMediaRecord, mediaRetryEvent } from './media-sync'

// <lexicon-media> shows one file of the open note. What
// it draws lives in its shadow root, so the picture or
// player and its blob address never reach the note's
// synced HTML. Only the tag and its data attributes do.

const objectUrls = new Map<string, string>()

const getObjectUrl = (record: MediaRecordT): string => {
	const savedUrl = objectUrls.get(record.key)
	if (savedUrl) return savedUrl
	const url = URL.createObjectURL(record.blob)
	objectUrls.set(record.key, url)
	return url
}

const shadowCss = `
:host {
	display: block;
	margin: var(--space-2, 8px) 0;
}

.media-image,
.media-video {
	display: block;
	max-width: 100%;
	max-height: 70vh;
	border-radius: var(--radius-md, 8px);
}

.media-video {
	width: 100%;
	background: #000;
}

.media-audio-box {
	border: var(--control-border-width, 1px) solid var(--border-default, currentColor);
	border-radius: var(--radius-md, 8px);
	background: var(--surface-default, transparent);
	padding: var(--space-3, 12px);
	display: flex;
	flex-direction: column;
	gap: var(--space-2, 8px);
}

.media-name {
	color: var(--text-secondary, inherit);
	font-size: var(--font-size-sm, 14px);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.media-audio {
	width: 100%;
}

.media-waiting {
	border: var(--control-border-width, 1px) dashed var(--border-default, currentColor);
	border-radius: var(--radius-md, 8px);
	color: var(--text-secondary, inherit);
	font-size: var(--font-size-sm, 14px);
	padding: var(--space-4, 16px);
	text-align: center;
}
`

// A file another device is still sending is looked for
// again this often, for a while.
const retryDelayMs = 8 * 1000
const retryLimit = 40

const kindLabels: Record<string, string> = { image: 'Image', video: 'Video', audio: 'Audio' }

class LexiconMedia extends HTMLElement {
	static observedAttributes = ['data-id']
	content: HTMLDivElement | null = null
	shownKey = ''
	loadCount = 0
	retryCount = 0
	retryTimer = 0

	handleRetry = () => {
		void this.load()
	}

	connectedCallback() {
		this.ensureShadow()
		window.addEventListener(mediaRetryEvent, this.handleRetry)
		void this.load()
	}

	disconnectedCallback() {
		window.removeEventListener(mediaRetryEvent, this.handleRetry)
		window.clearTimeout(this.retryTimer)
	}

	scheduleRetry() {
		const isOutOfTries = this.retryCount >= retryLimit
		if (isOutOfTries) return
		this.retryCount += 1
		window.clearTimeout(this.retryTimer)
		this.retryTimer = window.setTimeout(this.handleRetry, retryDelayMs)
	}

	attributeChangedCallback() {
		if (this.isConnected) void this.load()
	}

	ensureShadow() {
		if (this.shadowRoot) return
		const shadow = this.attachShadow({ mode: 'open' })
		const style = document.createElement('style')
		style.textContent = shadowCss
		this.content = document.createElement('div')
		shadow.append(style, this.content)
	}

	async load() {
		const mediaId = this.dataset.id ?? ''
		const noteId = notesState.currentNoteId
		const key = buildMediaKey(noteId, mediaId)
		const isShown = this.shownKey === key
		if (isShown) return
		this.loadCount += 1
		const thisLoad = this.loadCount
		const note = getNoteById(noteId)
		const canDownload = checkCanSyncMedia(note?.isOnServer === true)
		const isFirstTry = this.retryCount === 0
		if (canDownload && isFirstTry) this.showWaiting(`Loading ${this.getKindLabel().toLowerCase()}…`)
		const record = await findMediaRecord(noteId, mediaId, canDownload).catch(() => undefined)
		const isStale = thisLoad !== this.loadCount
		if (isStale) return
		if (!record && canDownload) this.scheduleRetry()
		if (!record) return this.showWaiting(this.getMissingText(canDownload))
		this.showRecord(record)
		this.shownKey = key
	}

	getKindLabel(): string {
		return kindLabels[this.dataset.kind ?? ''] ?? 'File'
	}

	getMissingText(canDownload: boolean): string {
		const label = this.getKindLabel()
		if (canDownload) return `${label} still syncing. It shows here once it's uploaded.`
		return `${label} isn't on this device`
	}

	showWaiting(text: string) {
		const content = this.content
		if (!content) return
		const box = document.createElement('div')
		box.className = 'media-waiting'
		box.textContent = text
		content.replaceChildren(box)
	}

	buildImage(url: string, name: string): HTMLElement {
		const image = document.createElement('img')
		image.className = 'media-image'
		image.src = url
		image.alt = name
		image.draggable = false
		return image
	}

	buildVideo(url: string, name: string): HTMLElement {
		const video = document.createElement('video')
		video.className = 'media-video'
		video.setAttribute('aria-label', name)
		video.src = url
		video.controls = true
		video.preload = 'metadata'
		video.playsInline = true
		return video
	}

	buildAudio(url: string, name: string): HTMLElement {
		const box = document.createElement('div')
		box.className = 'media-audio-box'
		const nameElement = document.createElement('div')
		nameElement.className = 'media-name'
		nameElement.textContent = name
		const audio = document.createElement('audio')
		audio.className = 'media-audio'
		audio.src = url
		audio.controls = true
		audio.preload = 'metadata'
		box.append(nameElement, audio)
		return box
	}

	showRecord(record: MediaRecordT) {
		const content = this.content
		if (!content) return
		const url = getObjectUrl(record)
		const isImage = record.kind === 'image'
		const isVideo = record.kind === 'video'
		if (isImage) return content.replaceChildren(this.buildImage(url, record.name))
		if (isVideo) return content.replaceChildren(this.buildVideo(url, record.name))
		content.replaceChildren(this.buildAudio(url, record.name))
	}
}

export const registerMediaElement = () => {
	const isDefined = customElements.get(mediaTagName) !== undefined
	if (isDefined) return
	customElements.define(mediaTagName, LexiconMedia)
}
