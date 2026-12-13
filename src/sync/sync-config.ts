// The API address is baked in at build time from
// VITE_API_URL. Without it the app stays local only.
const configuredApiUrl: string = import.meta.env.VITE_API_URL ?? ''

export const apiUrl = configuredApiUrl.replace(/\/+$/, '')
export const liveUrl = `${apiUrl.replace(/^http/, 'ws')}/live`
export const isSyncConfigured = apiUrl !== ''

// Where Google sends the browser back to: this page,
// without any fragment.
export const getAppUrl = (): string => {
	return `${window.location.origin}${window.location.pathname}`
}
