<script lang="ts">
	import { getTheme, subscribeToTheme, toaster } from '@tasteee/zest'
	import NoteEditor from './components/note-editor/NoteEditor.svelte'
	import NoteList from './components/note-list/NoteList.svelte'
	import SignInScreen from './components/sign-in-screen/SignInScreen.svelte'
	import { notesState, setTheme } from './notes/notes-state.svelte'
	import { accountState } from './sync/account-state.svelte'
	import { isSyncConfigured } from './sync/sync-config'
	import { startSyncing } from './sync/sync-runner'

	const showToast = (message: string) => {
		toaster.show(message)
	}

	startSyncing(showToast)

	// With sync set up, the notes stay hidden until someone
	// signs in. A build without a server stays local only.
	const isSignedIn = $derived(accountState.user !== null)
	const shouldShowSignIn = $derived(isSyncConfigured && !isSignedIn)

	const rootElement = document.documentElement
	const keyboardMinimumHeight = 120

	// The stylesheet reads the open screen off the root.
	$effect(() => {
		rootElement.dataset.screen = notesState.screen
	})

	// Zest owns the theme. The app keeps a copy so the
	// editor bar can flip to the opposite one.
	$effect(() => {
		setTheme(getTheme())
		const stopListening = subscribeToTheme((themeState) => setTheme(themeState.theme))
		return stopListening
	})

	// Phones lay the page out behind the keyboard, so the
	// screen is pinned to the visible area instead. The
	// keyboard also covers the home bar, so the bar drops
	// its safe area gap while the keyboard is open.
	$effect(() => {
		const viewport = window.visualViewport
		if (!viewport) return

		const handleViewportChange = () => {
			const hiddenHeight = window.innerHeight - viewport.height
			const isKeyboardOpen = hiddenHeight > keyboardMinimumHeight
			const keyboardState = isKeyboardOpen ? 'open' : 'closed'
			rootElement.style.setProperty('--viewport-top', `${viewport.offsetTop}px`)
			rootElement.style.setProperty('--viewport-height', `${viewport.height}px`)
			rootElement.dataset.keyboard = keyboardState
		}

		const stopWatching = () => {
			viewport.removeEventListener('resize', handleViewportChange)
			viewport.removeEventListener('scroll', handleViewportChange)
		}

		viewport.addEventListener('resize', handleViewportChange)
		viewport.addEventListener('scroll', handleViewportChange)
		handleViewportChange()
		return stopWatching
	})
</script>

{#if shouldShowSignIn}
	<SignInScreen />
{/if}

{#if !shouldShowSignIn}
	<NoteList />
	<NoteEditor />
{/if}
<z-toaster position="top-center"></z-toaster>
