<script lang="ts">
	import type { EditorT } from '../../notes/notes-editor'
	import { findLinkAtSelection, getOpenableAddress, getShortAddress, openLinkAddress } from '../../notes/note-links'
	import { notesState } from '../../notes/notes-state.svelte'
	import './link-popover.css'

	type LinkPopoverPropsT = {
		bodyElement: HTMLElement | undefined
		editor: EditorT | undefined
	}

	type PlacementT = {
		left: number
		top: number
		isBelow: boolean
	}

	const props: LinkPopoverPropsT = $props()

	// The note body is editable, so a tap on a link only
	// puts the caret in it. While the caret is in a link,
	// this small bar floats over it with Open and Remove.
	let linkElement = $state.raw<HTMLAnchorElement>()
	let popoverElement = $state<HTMLElement>()
	let placement = $state<PlacementT>({ left: 0, top: 0, isBelow: false })

	const edgeGap = 8
	const linkGap = 10

	const linkAddress = $derived(getOpenableAddress(linkElement?.getAttribute('href') ?? ''))
	const shortAddress = $derived(getShortAddress(linkAddress))
	const canOpen = $derived(linkAddress !== '')
	const isOpen = $derived(linkElement !== undefined && notesState.screen === 'editor')

	// Floats on the inverse surface, like the editor bar.
	const popoverTheme = $derived(notesState.theme === 'dark' ? 'light' : 'dark')

	// The editor slides in with a transform, so this is
	// placed inside it, measured from its top left corner.
	const placeOverLink = () => {
		const link = linkElement
		const popover = popoverElement
		const frame = props.bodyElement?.closest('.note-editor')
		if (!link || !popover || !frame) return
		const frameRect = frame.getBoundingClientRect()
		const linkRect = link.getClientRects()[0] ?? link.getBoundingClientRect()
		const popoverWidth = popover.offsetWidth
		const popoverHeight = popover.offsetHeight
		const linkCenter = linkRect.left + linkRect.width / 2 - frameRect.left
		const maxLeft = frameRect.width - popoverWidth - edgeGap
		const left = Math.min(Math.max(linkCenter - popoverWidth / 2, edgeGap), Math.max(maxLeft, edgeGap))
		const topAbove = linkRect.top - frameRect.top - popoverHeight - linkGap
		const isBelow = topAbove < edgeGap
		const topBelow = linkRect.bottom - frameRect.top + linkGap
		placement = { left, top: isBelow ? topBelow : topAbove, isBelow }
	}

	const handleSelectionChange = () => {
		const bodyElement = props.bodyElement
		if (!bodyElement) return
		const isPressingPopover = popoverElement?.matches(':active') ?? false
		if (isPressingPopover) return
		linkElement = findLinkAtSelection(bodyElement)
	}

	const handleViewportChange = () => {
		if (linkElement) placeOverLink()
	}

	$effect(() => {
		if (!isOpen || !popoverElement) return
		void shortAddress
		placeOverLink()
	})

	// Keeps the caret and the keyboard in the note.
	const handlePointerDown = (event: PointerEvent) => {
		event.preventDefault()
	}

	const openLink = () => {
		openLinkAddress(linkAddress)
	}

	const removeLink = () => {
		const link = linkElement
		if (!link) return
		props.editor?.removeLink(link)
		linkElement = undefined
	}
</script>

<svelte:document onselectionchange={handleSelectionChange} onscrollcapture={handleViewportChange} />
<svelte:window onresize={handleViewportChange} />

{#if isOpen}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="link-popover"
		class:isBelow={placement.isBelow}
		data-theme={popoverTheme}
		style:left="{placement.left}px"
		style:top="{placement.top}px"
		bind:this={popoverElement}
		onpointerdown={handlePointerDown}
	>
		<div class="link-popover-bar" role="toolbar" aria-label="Link">
			<z-icon class="link-popover-icon" name="link"></z-icon>
			<span class="link-popover-address" title={linkAddress}>{shortAddress || 'Link'}</span>
			{#if canOpen}
				<z-button size="sm" kind="ghost" onclick={openLink}>
					Open
					<z-icon slot="end" name="arrow-square-out"></z-icon>
				</z-button>
			{/if}
			<z-button size="sm" kind="ghost" is-icon aria-label="Remove link" onclick={removeLink}>
				<z-icon name="link-break"></z-icon>
			</z-button>
		</div>
	</div>
{/if}
