<script lang="ts">
	import { toaster } from '@tasteee/zest'
	import ColorDot from '../color-dot/ColorDot.svelte'
	import { mediaAccept } from '../../media/media-files'
	import { addFilesToNote } from '../../media/media-insert'
	import { mediaProgress } from '../../media/media-progress.svelte'
	import type { MediaKindT } from '../../media/media-store'
	import type { EditorT } from '../../notes/notes-editor'
	import { closeBarRow, notesState, setBarMode, toggleBarRow } from '../../notes/notes-state.svelte'
	import './editor-bar.css'

	type EditorBarPropsT = {
		editor: EditorT | undefined
	}

	type LineToolT = {
		label: string
		icon: string
		run: () => void
	}

	type SelectionToolT = {
		command: string
		label: string
		icon: string
	}

	type WeightT = {
		markClass: string
		label: string
	}

	const props: EditorBarPropsT = $props()

	const weights: WeightT[] = [
		{ markClass: 'isRegular', label: 'Regular' },
		{ markClass: 'isMedium', label: 'Medium' },
		{ markClass: 'isSemibold', label: 'Semibold' },
		{ markClass: 'isBold', label: 'Bold' }
	]

	const colors = ['Red', 'Orange', 'Yellow', 'Green', 'Cyan', 'Blue', 'Purple', 'Pink']

	// The bar that is always there. Every button acts on
	// the line the caret is in. No menus.
	const addPickedFiles = async (files: File[]) => {
		const editor = props.editor
		const noteId = notesState.currentNoteId
		const canAdd = editor !== undefined && noteId !== '' && files.length > 0
		if (!canAdd) return
		const outcome = await addFilesToNote(editor, noteId, files)
		for (const message of outcome.messages) toaster.show(message)
	}

	// Opens the device's own file picker, or the photo and
	// camera sheet on a phone. The input lives only until
	// a choice is made.
	const pickFiles = (kind: MediaKindT) => {
		const input = document.createElement('input')
		input.type = 'file'
		input.accept = mediaAccept[kind]
		input.multiple = true
		input.hidden = true

		input.addEventListener('change', () => {
			const files = [...(input.files ?? [])]
			input.remove()
			void addPickedFiles(files)
		})

		input.addEventListener('cancel', () => input.remove())
		document.body.append(input)
		input.click()
	}

	const lineTools: LineToolT[] = [
		{ label: 'Text size', icon: 'text-aa', run: () => props.editor?.cycleTextSize() },
		{ label: 'Quote', icon: 'quotes', run: () => props.editor?.toggleQuote() },
		{ label: 'List', icon: 'list-bullets', run: () => props.editor?.cycleList() },
		{ label: 'Callout', icon: 'megaphone', run: () => props.editor?.cycleCallout() },
		{ label: 'Divider', icon: 'minus', run: () => props.editor?.insertDivider() },
		{ label: 'Image', icon: 'image', run: () => pickFiles('image') },
		{ label: 'Audio', icon: 'music-notes', run: () => pickFiles('audio') },
		{ label: 'Video', icon: 'video', run: () => pickFiles('video') }
	]

	const selectionTools: SelectionToolT[] = [
		{ command: 'italic', label: 'Italic', icon: 'text-italic' },
		{ command: 'underline', label: 'Underline', icon: 'text-underline' },
		{ command: 'strikeThrough', label: 'Strikethrough', icon: 'text-strikethrough' }
	]

	let linkText = $state('')

	// The bar floats on the inverse surface, so it takes
	// the theme opposite to the page.
	const barTheme = $derived(notesState.theme === 'dark' ? 'light' : 'dark')
	const isResting = $derived(notesState.barMode === 'resting')
	const isSelecting = $derived(notesState.barMode === 'selection')
	const isWeightOpen = $derived(isSelecting && notesState.barRow === 'weight')
	const isColorOpen = $derived(isSelecting && notesState.barRow === 'color')
	const isLinkOpen = $derived(isSelecting && notesState.barRow === 'link')

	// A tap on the toolbar can collapse the text selection
	// before the click lands, mostly on phones. While a
	// press is in flight the bar ignores selection changes,
	// so the tapped button stays put and still has a
	// remembered selection to act on.
	const pressSettleMilliseconds = 400
	const pressState = { isPressingBar: false, settleTimer: 0 }

	const checkIsTypingLink = (): boolean => {
		const focusedElement = document.activeElement
		if (!focusedElement) return false
		return focusedElement.closest('.editor-bar-link') !== null
	}

	const handleSelectionChange = () => {
		const editor = props.editor
		if (!editor) return
		const isTypingLink = checkIsTypingLink()
		if (isTypingLink) return
		if (pressState.isPressingBar) return
		const hasSelectedText = editor.rememberSelection()
		const isUnknown = hasSelectedText === undefined
		if (isUnknown) return
		const nextMode = hasSelectedText ? 'selection' : 'resting'
		setBarMode(nextMode)
	}

	const endBarPress = () => {
		pressState.isPressingBar = false
	}

	// Also stops the press from moving focus out of the note.
	const handleBarPointerDown = (event: PointerEvent) => {
		const pressedElement = event.target as HTMLElement
		const isField = pressedElement.closest('z-input') !== null
		if (isField) return
		event.preventDefault()
		window.clearTimeout(pressState.settleTimer)
		pressState.isPressingBar = true
	}

	const handleBarPointerEnd = () => {
		if (!pressState.isPressingBar) return
		window.clearTimeout(pressState.settleTimer)
		pressState.settleTimer = window.setTimeout(endBarPress, pressSettleMilliseconds)
	}

	const handleLinkInput = (event: CustomEvent<{ value: string }>) => {
		linkText = event.detail.value
	}

	const applyLink = () => {
		const linkAddress = linkText.trim()
		const isBlank = linkAddress === ''
		if (isBlank) return
		props.editor?.applyLink(linkAddress)
		linkText = ''
		closeBarRow()
	}

	const applyMark = (markClass: string) => {
		props.editor?.applyMark(markClass)
	}

	const applyCommand = (command: string) => {
		props.editor?.applyCommand(command)
	}

	const openWeightRow = () => toggleBarRow('weight')
	const openColorRow = () => toggleBarRow('color')
	const openLinkRow = () => toggleBarRow('link')
	const clearColor = () => applyMark('isPlain')
</script>

<svelte:document
	onselectionchange={handleSelectionChange}
	onpointerup={handleBarPointerEnd}
	onpointercancel={handleBarPointerEnd}
/>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="editor-bar" data-theme={barTheme} onpointerdown={handleBarPointerDown}>
	{#if mediaProgress.isBusy}
		<div class="editor-bar-progress" role="status">
			<span class="editor-bar-progress-label">{mediaProgress.label}</span>
			<z-progress value={mediaProgress.percent} size="sm" aria-label="Progress"></z-progress>
			<span class="editor-bar-progress-percent">{mediaProgress.percent}%</span>
		</div>
	{/if}

	<z-toolbar class="editor-bar-row" class:isOpen={isWeightOpen} aria-label="Text weight">
		{#each weights as weight (weight.markClass)}
			<z-button size="md" kind="ghost" onclick={() => applyMark(weight.markClass)}>
				<span class="mark {weight.markClass}">{weight.label}</span>
			</z-button>
		{/each}
	</z-toolbar>

	<z-toolbar class="editor-bar-row isColor" class:isOpen={isColorOpen} aria-label="Text color">
		<ColorDot color="Clear" label="No color" onpick={clearColor} />
		{#each colors as color (color)}
			<ColorDot {color} label={color} onpick={() => applyMark(`is${color}`)} />
		{/each}
	</z-toolbar>

	<div class="editor-bar-row editor-bar-link" class:isOpen={isLinkOpen}>
		<z-input
			type="url"
			size="md"
			aria-label="Link address"
			placeholder="Paste a link"
			value={linkText}
			oninput={handleLinkInput}
		></z-input>
		<z-button size="md" tone="secondary" onclick={applyLink}>Add</z-button>
	</div>

	<z-toolbar class="editor-bar-row isResting" class:isOpen={isResting} aria-label="Line tools">
		{#each lineTools as tool (tool.label)}
			<z-button size="md" kind="ghost" is-icon aria-label={tool.label} onclick={tool.run}>
				<z-icon name={tool.icon} size="xl"></z-icon>
			</z-button>
		{/each}
	</z-toolbar>

	<z-toolbar class="editor-bar-row" class:isOpen={isSelecting} aria-label="Text style">
		<z-button size="md" kind="ghost" is-icon aria-label="Weight" onclick={openWeightRow}>
			<z-icon name="text-b" size="xl"></z-icon>
		</z-button>
		{#each selectionTools as tool (tool.command)}
			<z-button size="md" kind="ghost" is-icon aria-label={tool.label} onclick={() => applyCommand(tool.command)}>
				<z-icon name={tool.icon} size="xl"></z-icon>
			</z-button>
		{/each}
		<z-button size="md" kind="ghost" is-icon aria-label="Color" onclick={openColorRow}>
			<z-icon name="palette" size="xl"></z-icon>
		</z-button>
		<z-button size="md" kind="ghost" is-icon aria-label="Link" onclick={openLinkRow}>
			<z-icon name="link" size="xl"></z-icon>
		</z-button>
	</z-toolbar>
</div>
