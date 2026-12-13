<script lang="ts">
	import { toaster } from '@tasteee/zest'
	import {
		closeOverlays,
		createNote,
		deleteCurrentNote,
		getCurrentNote,
		notesState,
		openOverlay,
		togglePin
	} from '../../notes/notes-state.svelte'
	import './note-settings.css'

	type NoteSettingsPropsT = {
		getBodyHtml: () => string
	}

	const props: NoteSettingsPropsT = $props()

	const isSettingsOpen = $derived(notesState.overlay === 'settings')
	const isDeleteOpen = $derived(notesState.overlay === 'delete')
	const isPinned = $derived(getCurrentNote()?.isPinned ?? false)
	const pinLabel = $derived(isPinned ? 'Unpin note' : 'Pin note')

	const duplicateNote = () => {
		const note = getCurrentNote()
		if (!note) return
		const copyTitle = `${note.title} copy`
		const copyTags = [...note.tags]

		createNote({
			title: copyTitle,
			bodyHtml: props.getBodyHtml(),
			tags: copyTags,
			preview: note.preview
		})

		closeOverlays()
		toaster.show('Note duplicated')
	}

	const shareNote = () => {
		closeOverlays()
		toaster.show('Link copied')
	}

	const askToDelete = () => {
		openOverlay('delete')
	}

	const deleteNote = () => {
		deleteCurrentNote()
		toaster.show('Note deleted')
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
		<z-button kind="soft" is-full-width onclick={togglePin}>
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
			Delete note
		</z-button>
	</div>
</z-drawer>

<z-alert-dialog
	heading="Delete this note?"
	description="You can't undo this. The note is removed for good."
	confirm-label="Delete note"
	cancel-label="Cancel"
	tone="danger"
	isOpen={isDeleteOpen}
	onconfirm={deleteNote}
	oncancel={handleDeleteCancel}
></z-alert-dialog>
