<script lang="ts">
	import { toaster } from '@tasteee/zest'
	import { deleteCurrentNote, duplicateCurrentNote, toggleCurrentPin } from '../../notes/note-actions'
	import { closeOverlays, getCurrentNote, notesState, openOverlay } from '../../notes/notes-state.svelte'
	import './note-settings.css'

	const currentNote = $derived(getCurrentNote())
	const isSettingsOpen = $derived(notesState.overlay === 'settings')
	const isDeleteOpen = $derived(notesState.overlay === 'delete')
	const isPinned = $derived(currentNote?.isPinned ?? false)
	const pinLabel = $derived(isPinned ? 'Unpin note' : 'Pin note')
	const isOwner = $derived((currentNote?.role ?? 'owner') === 'owner')
	const deleteLabel = $derived(isOwner ? 'Delete note' : 'Leave note')
	const deleteHeading = $derived(isOwner ? 'Delete this note?' : 'Leave this note?')
	const ownerDeleteText = "You can't undo this. The note is removed for good, for everyone it's shared with."
	const leaveText = 'It leaves your list. The owner can share it with you again.'
	const deleteDescription = $derived(isOwner ? ownerDeleteText : leaveText)

	const duplicateNote = async () => {
		closeOverlays()
		const isDuplicated = await duplicateCurrentNote()
		if (isDuplicated) toaster.show('Note duplicated')
	}

	const shareNote = () => {
		openOverlay('share')
	}

	const askToDelete = () => {
		openOverlay('delete')
	}

	const deleteNote = async () => {
		const outcome = await deleteCurrentNote()
		closeOverlays()
		const hasMessage = outcome.message !== ''
		if (hasMessage) toaster.show(outcome.message)
	}

	// The drawer and dialog also close themselves on Escape,
	// a backdrop tap or a drag. Only clear the state when it
	// still points at the one that closed.
	const handleDrawerClose = () => {
		const isStillSettings = notesState.overlay === 'settings'
		if (isStillSettings) closeOverlays()
	}

	const handleDeleteCancel = () => {
		const isStillDelete = notesState.overlay === 'delete'
		if (isStillDelete) closeOverlays()
	}
</script>

<z-drawer heading="Note settings" isOpen={isSettingsOpen} onclose={handleDrawerClose}>
	<div class="note-settings">
		<z-button kind="soft" is-full-width onclick={toggleCurrentPin}>
			<z-icon slot="start" name="push-pin"></z-icon>
			{pinLabel}
		</z-button>
		<z-button kind="soft" is-full-width onclick={duplicateNote}>
			<z-icon slot="start" name="copy"></z-icon>
			Duplicate
		</z-button>
		<z-button kind="soft" is-full-width onclick={shareNote}>
			<z-icon slot="start" name="share-fat"></z-icon>
			Share
		</z-button>
		<z-button kind="soft" tone="danger" is-full-width onclick={askToDelete}>
			<z-icon slot="start" name="trash"></z-icon>
			{deleteLabel}
		</z-button>
	</div>
</z-drawer>

<z-alert-dialog
	heading={deleteHeading}
	description={deleteDescription}
	confirm-label={deleteLabel}
	cancel-label="Cancel"
	tone="danger"
	isOpen={isDeleteOpen}
	onconfirm={deleteNote}
	oncancel={handleDeleteCancel}
></z-alert-dialog>
