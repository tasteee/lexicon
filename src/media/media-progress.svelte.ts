// What the app is doing with files right now, shown above
// the editor bar while a big file is being shrunk.

type MediaProgressT = {
	label: string
	percent: number
	isBusy: boolean
}

export const mediaProgress = $state<MediaProgressT>({ label: '', percent: 0, isBusy: false })

export const showMediaProgress = (label: string, fraction: number) => {
	mediaProgress.label = label
	mediaProgress.percent = Math.round(Math.min(1, Math.max(0, fraction)) * 100)
	mediaProgress.isBusy = true
}

export const hideMediaProgress = () => {
	mediaProgress.isBusy = false
	mediaProgress.label = ''
	mediaProgress.percent = 0
}
