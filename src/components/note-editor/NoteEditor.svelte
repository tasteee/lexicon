<script lang="ts">
	import { untrack } from 'svelte'
	import EditorBar from '../editor-bar/EditorBar.svelte'
	import NoteSettings from '../note-settings/NoteSettings.svelte'
	import { createEditor } from '../../notes/notes-editor'
	import type { EditorT } from '../../notes/notes-editor'
	import {
		closeNote,
		getCurrentNote,
		openOverlay,
		setNoteTitle,
		setPinned
	} from '../../notes/notes-state.svelte'
	import './note-editor.css'

	let titleInput = $state<HTMLInputElement>()
	let bodyElement = $state<HTMLElement>()
	let editor = $state.raw<EditorT>()

	const currentNote = $derived(getCurrentNote())
	const isPinned = $derived(currentNote?.isPinned ?? false)

	$effect(() => {
		if (bodyElement) editor = createEditor(bodyElement)
	})

	// Loads the note into the editable fields when it changes.
	// The fields are the live copy while the note is open.
	$effect(() => {
		const note = currentNote
		const titleField = titleInput
		const bodyField = bodyElement
		const isReady = note && titleField && bodyField
		if (!isReady) return

		untrack(() => {
			editor?.forgetSelection()
			titleField.value = note.title
			bodyField.innerHTML = note.bodyHtml
		})
	})

	const getBodyHtml = (): string => {
		return bodyElement?.innerHTML ?? ''
	}

	const handleBack = () => {
		if (!bodyElement) return
		const focusedElement = document.activeElement
		const isFocusedElement = focusedElement instanceof HTMLElement
		if (isFocusedElement) focusedElement.blur()
		const bodyText = bodyElement.textContent ?? ''
		closeNote(bodyElement.innerHTML, bodyText)
	}

	const handleTitleInput = () => {
		if (titleInput) setNoteTitle(titleInput.value)
	}

	const handlePinChange = (event: CustomEvent<{ active: boolean }>) => {
		setPinned(event.detail.active)
	}

	const openSettings = () => {
		openOverlay('settings')
	}

	const handleBodyClick = (event: MouseEvent) => {
		const clickedElement = event.target as HTMLElement
		const checkBox = clickedElement.closest('.check-box')
		checkBox?.parentElement?.classList.toggle('isChecked')
	}

	const handleBodyKeyDown = (event: KeyboardEvent) => {
		const isPlainEnter = event.key === 'Enter' && !event.shiftKey && !event.isComposing
		if (!isPlainEnter) return
		if (!editor) return
		const wasHandled = editor.handleEnterKey()
		if (wasHandled) event.preventDefault()
	}
</script>

<section class="note-editor">
	<div class="note-editor-top">
		<z-button kind="ghost" is-icon aria-label="Back to notes" onclick={handleBack}>
			<z-icon name="caret-left"></z-icon>
		</z-button>
		<span class="note-editor-spacer"></span>
		<z-swap aria-label="Pin note" isActive={isPinned} onchange={handlePinChange}>
			<z-icon slot="off" name="push-pin"></z-icon>
			<z-icon slot="on" name="push-pin" library="fill"></z-icon>
		</z-swap>
		<z-button kind="ghost" is-icon aria-label="Note settings" onclick={openSettings}>
			<z-icon name="dots-three"></z-icon>
		</z-button>
	</div>

	<div class="note-editor-scroll">
		<input
			class="note-editor-title"
			bind:this={titleInput}
			oninput={handleTitleInput}
			autocomplete="off"
			placeholder="Title"
			aria-label="Note title"
		/>
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<div
			class="note-content note-editor-body"
			bind:this={bodyElement}
			onclick={handleBodyClick}
			onkeydown={handleBodyKeyDown}
			contenteditable="true"
			spellcheck="false"
			role="textbox"
			tabindex="0"
			aria-multiline="true"
			aria-label="Note body"
		></div>
	</div>

	<EditorBar {editor} />
</section>

<NoteSettings {getBodyHtml} />
