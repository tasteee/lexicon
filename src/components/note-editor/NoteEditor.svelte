<script lang="ts">
	import { toaster } from '@tasteee/zest'
	import EditorBar from '../editor-bar/EditorBar.svelte'
	import LinkPopover from '../link-popover/LinkPopover.svelte'
	import NoteSettings from '../note-settings/NoteSettings.svelte'
	import PresenceAvatars from '../presence-avatars/PresenceAvatars.svelte'
	import ShareDrawer from '../share-drawer/ShareDrawer.svelte'
	import { addFilesToNote } from '../../media/media-insert'
	import { forgetNoteDoc, getBodyText, getTitleText, loadNoteDoc } from '../../notes/note-docs'
	import { closeCurrentNote, setCurrentPinned } from '../../notes/note-actions'
	import { createEditor } from '../../notes/notes-editor'
	import { openLinkAddress } from '../../notes/note-links'
	import type { EditorT } from '../../notes/notes-editor'
	import { formatNoteTime, getEditorName, getOtherMemberNames, joinNames } from '../../notes/notes-data'
	import { getCurrentNote, notesState, openOverlay, removeNoteRecord } from '../../notes/notes-state.svelte'
	import { bindBodyToText, bindInputToText } from '../../notes/text-binding'
	import { accountState } from '../../sync/account-state.svelte'
	import { connectLiveNote } from '../../sync/live-note.svelte'
	import './note-editor.css'

	let titleInput = $state<HTMLInputElement>()
	let bodyElement = $state<HTMLElement>()
	let editor = $state.raw<EditorT>()

	const currentNote = $derived(getCurrentNote())
	const currentNoteId = $derived(notesState.currentNoteId)
	const isPinned = $derived(currentNote?.isPinned ?? false)
	const isOnServer = $derived(currentNote?.isOnServer ?? false)
	const sessionToken = $derived(accountState.token)
	const canGoLive = $derived(isOnServer && sessionToken !== '')
	const myEmail = $derived(accountState.user?.email ?? '')

	// "Shared with Ana · Edited Today 3:40 PM by Ana"
	const buildMetaText = (): string => {
		const note = currentNote
		if (!note) return ''
		const otherNames = getOtherMemberNames(note, myEmail)
		const isShared = otherNames.length > 0
		const sharedPart = isShared ? `Shared with ${joinNames(otherNames)}` : ''
		const hasTime = note.updatedAt > 0
		const timeText = hasTime ? formatNoteTime(note.updatedAt) : ''
		const editorName = getEditorName(note, myEmail)
		const editorText = editorName !== '' ? ` by ${editorName}` : ''
		const editedPart = hasTime ? `Edited ${timeText}${editorText}` : ''
		const parts = [sharedPart, editedPart].filter((part) => part !== '')
		return parts.join(' · ')
	}

	const metaText = $derived(buildMetaText())
	const hasMetaText = $derived(metaText !== '')

	$effect(() => {
		if (bodyElement) editor = createEditor(bodyElement)
	})

	// Ties the title and body fields to the open note's doc.
	// The doc is the live copy; the fields mirror it.
	$effect(() => {
		const noteId = currentNoteId
		const titleField = titleInput
		const bodyField = bodyElement
		const isReady = noteId !== '' && titleField && bodyField
		if (!isReady) return

		const binding = { isCancelled: false, unbind: () => {} }

		const bindFields = async () => {
			const doc = await loadNoteDoc(noteId)
			if (binding.isCancelled) return
			editor?.forgetSelection()
			const unbindTitle = bindInputToText(titleField, getTitleText(doc))
			const unbindBody = bindBodyToText(bodyField, getBodyText(doc))
			// Older notes can end in a callout with no line
			// under it. Adding one now gives a spot to tap.
			editor?.ensureEndingLine()

			binding.unbind = () => {
				unbindTitle()
				unbindBody()
			}
		}

		void bindFields()

		return () => {
			binding.isCancelled = true
			binding.unbind()
		}
	})

	const handleLostAccess = async (noteId: string) => {
		removeNoteRecord(noteId)
		await forgetNoteDoc(noteId)
		toaster.show('That note is no longer shared with you')
	}

	// Joins the note's live room while it's open and synced.
	$effect(() => {
		const noteId = currentNoteId
		const isEditorOpen = notesState.screen === 'editor'
		const shouldConnect = noteId !== '' && isEditorOpen && canGoLive
		if (!shouldConnect) return

		const connection = { isCancelled: false, disconnect: () => {} }

		const connect = async () => {
			const doc = await loadNoteDoc(noteId)
			if (connection.isCancelled) return
			const onLostAccess = () => void handleLostAccess(noteId)
			connection.disconnect = connectLiveNote({ noteId, doc, onLostAccess })
		}

		void connect()

		return () => {
			connection.isCancelled = true
			connection.disconnect()
		}
	})

	const handleBack = () => {
		const focusedElement = document.activeElement
		const isFocusedElement = focusedElement instanceof HTMLElement
		if (isFocusedElement) focusedElement.blur()
		void closeCurrentNote()
	}

	const handlePinChange = (event: CustomEvent<{ active: boolean }>) => {
		setCurrentPinned(event.detail.active)
	}

	const openSettings = () => {
		openOverlay('settings')
	}

	// A tap in the empty space under the last line, not on
	// any line, means the person wants to write below it.
	const checkIsBelowLastLine = (event: MouseEvent): boolean => {
		const isOnBody = event.target === bodyElement
		if (!isOnBody) return false
		const lastBlock = bodyElement?.lastElementChild
		if (!lastBlock) return true
		const lastLineBottom = lastBlock.getBoundingClientRect().bottom
		return event.clientY > lastLineBottom
	}

	// On a computer, Ctrl or Cmd and a click opens a link
	// right away. A plain tap shows the link's Open button.
	const checkIsOpenLinkClick = (event: MouseEvent): boolean => {
		const isOpenClick = event.ctrlKey || event.metaKey
		if (!isOpenClick) return false
		const clickedElement = event.target as HTMLElement
		const link = clickedElement.closest('a[href]')
		if (!link) return false
		event.preventDefault()
		openLinkAddress(link.getAttribute('href') ?? '')
		return true
	}

	const handleBodyClick = (event: MouseEvent) => {
		const wasLinkOpened = checkIsOpenLinkClick(event)
		if (wasLinkOpened) return
		const clickedElement = event.target as HTMLElement
		const checkBox = clickedElement.closest('.check-box')
		checkBox?.parentElement?.classList.toggle('isChecked')
		const isBelowLastLine = checkIsBelowLastLine(event)
		if (isBelowLastLine) editor?.focusEndOfNote()
	}

	// Deleting the blank line under a final callout puts
	// it straight back, so the box never traps the caret.
	// Enter starts the new line with no bold, color or the
	// like, and typed letters never pick up a color the
	// browser carried over on its own.
	const handleBodyInput = (event: Event) => {
		editor?.ensureEndingLine()
		const inputType = (event as InputEvent).inputType
		const isNewLine = inputType === 'insertParagraph'
		if (isNewLine) editor?.clearFormattingOnNewLine()
		const isTyping = inputType === 'insertText'
		if (isTyping) editor?.removeBrowserStyling()
	}

	// ---------- dropping files in ----------

	let isDraggingFiles = $state(false)

	const checkHasFiles = (event: DragEvent): boolean => {
		const types = event.dataTransfer?.types ?? []
		return [...types].includes('Files')
	}

	// The whole window takes a drop while a note is open, so
	// a file let go beside the column still lands in the
	// note instead of opening in the tab.
	const handleWindowDragOver = (event: DragEvent) => {
		const isEditorOpen = notesState.screen === 'editor'
		const hasFiles = checkHasFiles(event)
		if (!isEditorOpen || !hasFiles) return
		event.preventDefault()
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
		isDraggingFiles = true
	}

	// Leaving to a spot outside the window ends the drag.
	const handleWindowDragLeave = (event: DragEvent) => {
		const isLeavingWindow = event.relatedTarget === null
		if (isLeavingWindow) isDraggingFiles = false
	}

	const handleWindowDrop = (event: DragEvent) => {
		isDraggingFiles = false
		const hasFiles = checkHasFiles(event)
		const isEditorOpen = notesState.screen === 'editor'
		if (!hasFiles || !isEditorOpen) return
		event.preventDefault()
		const files = [...(event.dataTransfer?.files ?? [])]
		const noteId = currentNoteId
		const canAdd = editor !== undefined && noteId !== '' && files.length > 0
		if (!canAdd || !editor) return
		const isOnLine = editor.placeCaretAtPoint(event.clientX, event.clientY)
		if (!isOnLine) editor.forgetSelection()
		void addDroppedFiles(editor, noteId, files)
	}

	const addDroppedFiles = async (noteEditor: EditorT, noteId: string, files: File[]) => {
		const outcome = await addFilesToNote(noteEditor, noteId, files)
		for (const message of outcome.messages) toaster.show(message)
	}

	const handleBodyKeyDown = (event: KeyboardEvent) => {
		const isPlainEnter = event.key === 'Enter' && !event.shiftKey && !event.isComposing
		if (!isPlainEnter) return
		if (!editor) return
		const wasHandled = editor.handleEnterKey()
		if (wasHandled) event.preventDefault()
	}
</script>

<svelte:window ondragover={handleWindowDragOver} ondragleave={handleWindowDragLeave} ondrop={handleWindowDrop} />

<section class="note-editor" class:isDraggingFiles>
	<div class="note-editor-top">
		<z-button kind="ghost" is-icon aria-label="Back to notes" onclick={handleBack}>
			<z-icon name="caret-left"></z-icon>
		</z-button>
		<span class="note-editor-spacer"></span>
		<PresenceAvatars />
		<z-swap aria-label="Pin note" isActive={isPinned} onchange={handlePinChange}>
			<z-icon slot="off" name="push-pin"></z-icon>
			<z-icon slot="on" name="push-pin" library="fill"></z-icon>
		</z-swap>
		<z-button kind="ghost" is-icon aria-label="Note settings" onclick={openSettings}>
			<z-icon name="dots-three"></z-icon>
		</z-button>
	</div>

	<div class="note-editor-scroll">
		<input class="note-editor-title" bind:this={titleInput} autocomplete="off" placeholder="Title" aria-label="Note title" />
		{#if hasMetaText}
			<p class="note-editor-meta">{metaText}</p>
		{/if}
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<div
			class="note-content note-editor-body"
			bind:this={bodyElement}
			onclick={handleBodyClick}
			onkeydown={handleBodyKeyDown}
			oninput={handleBodyInput}
			contenteditable="true"
			spellcheck="false"
			role="textbox"
			tabindex="0"
			aria-multiline="true"
			aria-label="Note body"
		></div>
	</div>

	<div class="note-editor-drop" aria-hidden="true">
		<z-icon name="plus" size="xl"></z-icon>
		<span>Drop to add to the note</span>
	</div>

	<LinkPopover {bodyElement} {editor} />
	<EditorBar {editor} />
</section>

<NoteSettings />
<ShareDrawer />
