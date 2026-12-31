import type { MediaKindT } from './media-store'

// Big files are made smaller on the device before they're
// saved or sent: photos to 1080 pixels on their longest
// side, videos to 1080p, and long audio to a 192 kbps
// file. When shrinking fails or doesn't help, the
// original is kept.

export const maxImageSide = 1080
const maxVideoShortSide = 1080
const maxVideoLongSide = 1920
const videoBitrate = 4_000_000
const videoAudioBitrate = 128_000
const audioBitrate = 192_000

// Smaller files than these are left as they are.
const videoShrinkFromBytes = 8 * 1024 * 1024
const audioShrinkFromBytes = 4 * 1024 * 1024
const imageShrinkFromBytes = 1024 * 1024

// A shrunk file is kept only when it's at least this much
// smaller than the original.
const keepRatio = 0.9

// Animations and drawings would lose what makes them what
// they are on a canvas.
const keepAsIsImageTypes = ['image/gif', 'image/svg+xml']

export type ProgressListenerT = (fraction: number) => void

const renameWithExtension = (name: string, extension: string): string => {
	const dotIndex = name.lastIndexOf('.')
	const baseName = dotIndex > 0 ? name.slice(0, dotIndex) : name
	return `${baseName}.${extension}`
}

export const fitInside = (width: number, height: number, maxSide: number) => {
	const longSide = Math.max(width, height)
	const scale = Math.min(1, maxSide / longSide)
	return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

// Even sizes, since most video encoders need them.
export const fitVideo = (width: number, height: number) => {
	const shortSide = Math.min(width, height)
	const longSide = Math.max(width, height)
	const scale = Math.min(1, maxVideoShortSide / shortSide, maxVideoLongSide / longSide)
	const toEven = (value: number) => Math.max(2, Math.round((value * scale) / 2) * 2)
	return { width: toEven(width), height: toEven(height), isSmaller: scale < 1 }
}

const canvasToBlob = (canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> => {
	return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

// WebP where the browser can write it (Safari can't), else
// JPEG, or PNG for a PNG so see-through parts stay clear.
const encodeCanvas = async (canvas: HTMLCanvasElement, sourceType: string): Promise<Blob | null> => {
	const webp = await canvasToBlob(canvas, 'image/webp', 0.85)
	const isWebp = webp?.type === 'image/webp'
	if (isWebp) return webp
	const isPng = sourceType === 'image/png'
	if (isPng) return canvasToBlob(canvas, 'image/png', 1)
	return canvasToBlob(canvas, 'image/jpeg', 0.85)
}

const extensionsByType: Record<string, string> = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' }

const shrinkImage = async (file: File): Promise<File> => {
	const isKeptAsIs = keepAsIsImageTypes.includes(file.type)
	if (isKeptAsIs) return file
	const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
	const originalWidth = bitmap.width
	const originalHeight = bitmap.height
	const size = fitInside(originalWidth, originalHeight, maxImageSide)
	const isResized = size.width < originalWidth || size.height < originalHeight
	const isAlreadySmall = !isResized && file.size <= imageShrinkFromBytes

	if (isAlreadySmall) {
		bitmap.close()
		return file
	}

	const canvas = document.createElement('canvas')
	canvas.width = size.width
	canvas.height = size.height
	const context = canvas.getContext('2d')
	context?.drawImage(bitmap, 0, 0, size.width, size.height)
	bitmap.close()
	const blob = await encodeCanvas(canvas, file.type)
	if (!blob) return file
	const isSmaller = blob.size < file.size
	const shouldKeepOriginal = !isResized && !isSmaller
	if (shouldKeepOriginal) return file
	const extension = extensionsByType[blob.type] ?? 'jpg'
	return new File([blob], renameWithExtension(file.name, extension), { type: blob.type })
}

const checkHasWebCodecs = (): boolean => {
	return typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined'
}

type MediabunnyT = typeof import('mediabunny')

// Loaded only when a file needs it, so opening the app
// stays as quick as before.
const loadMediabunny = (): Promise<MediabunnyT> => import('mediabunny')

type OutputChoiceT = {
	format: InstanceType<MediabunnyT['Mp4OutputFormat']> | InstanceType<MediabunnyT['WebMOutputFormat']>
	extension: string
	mimeType: string
}

const pickOutputs = (mediabunny: MediabunnyT, isAudioOnly: boolean): OutputChoiceT[] => {
	const mp4 = { format: new mediabunny.Mp4OutputFormat({ fastStart: 'in-memory' }), extension: isAudioOnly ? 'm4a' : 'mp4', mimeType: isAudioOnly ? 'audio/mp4' : 'video/mp4' }
	const webm = { format: new mediabunny.WebMOutputFormat(), extension: 'webm', mimeType: isAudioOnly ? 'audio/webm' : 'video/webm' }
	return [mp4, webm]
}

const convertFile = async (file: File, kind: MediaKindT, onProgress: ProgressListenerT): Promise<File> => {
	const mediabunny = await loadMediabunny()
	const input = new mediabunny.Input({ source: new mediabunny.BlobSource(file), formats: mediabunny.ALL_FORMATS })
	const videoTrack = kind === 'video' ? await input.getPrimaryVideoTrack() : null
	const isAudioOnly = videoTrack === null
	const videoSize = videoTrack ? fitVideo(videoTrack.displayWidth, videoTrack.displayHeight) : null
	const isBigFile = file.size > (isAudioOnly ? audioShrinkFromBytes : videoShrinkFromBytes)
	const isBigPicture = videoSize?.isSmaller === true
	const needsShrinking = isBigFile || isBigPicture
	if (!needsShrinking) return file

	for (const choice of pickOutputs(mediabunny, isAudioOnly)) {
		const videoCodecs = choice.format.getSupportedVideoCodecs()
		const audioCodecs = choice.format.getSupportedAudioCodecs()
		const qualityOptions = { width: videoSize?.width, height: videoSize?.height, bitrate: videoBitrate }
		const videoCodec = isAudioOnly ? null : await mediabunny.getFirstEncodableVideoCodec(videoCodecs, qualityOptions)
		const audioCodec = await mediabunny.getFirstEncodableAudioCodec(audioCodecs, { bitrate: audioBitrate })
		const isMissingVideoCodec = !isAudioOnly && !videoCodec
		if (isMissingVideoCodec || !audioCodec) continue

		const target = new mediabunny.BufferTarget()
		const output = new mediabunny.Output({ format: choice.format, target })
		const audioQuality = new mediabunny.Quality({ bitrate: isAudioOnly ? audioBitrate : videoAudioBitrate })
		const videoOptions = videoCodec && videoSize ? { codec: videoCodec, width: videoSize.width, height: videoSize.height, quality: new mediabunny.Quality({ bitrate: videoBitrate }) } : undefined
		const audioOptions = { codec: audioCodec, quality: audioQuality, forceTranscode: true }
		const conversion = await mediabunny.Conversion.init({ input, output, video: videoOptions, audio: audioOptions, tracks: 'primary', showWarnings: false })
		if (!conversion.isValid) continue
		conversion.onProgress = (fraction) => onProgress(fraction)
		await conversion.execute()
		const buffer = target.buffer
		if (!buffer) continue
		const isWorthIt = buffer.byteLength < file.size * keepRatio || isBigPicture
		if (!isWorthIt) return file
		return new File([buffer], renameWithExtension(file.name, choice.extension), { type: choice.mimeType })
	}

	return file
}

// Never throws: a file that can't be shrunk goes in as it
// was picked.
export const shrinkMediaFile = async (file: File, kind: MediaKindT, onProgress: ProgressListenerT): Promise<File> => {
	try {
		if (kind === 'image') return await shrinkImage(file)
		if (!checkHasWebCodecs()) return file
		return await convertFile(file, kind, onProgress)
	} catch {
		return file
	}
}
