<script lang="ts">
	import { openNote } from '../../notes/notes-state.svelte'
	import { formatNoteDate } from '../../notes/notes-data'
	import type { NoteT } from '../../notes/notes-data'
	import './note-row.css'

	type NoteRowPropsT = {
		note: NoteT
	}

	const props: NoteRowPropsT = $props()
	const hasTitle = $derived(props.note.title.trim() !== '')
	const titleText = $derived(hasTitle ? props.note.title : 'Untitled')
	const dateText = $derived(formatNoteDate(props.note.updatedAt))
	const isShared = $derived(props.note.role === 'editor')

	const handleClick = () => {
		openNote(props.note.id)
	}
</script>

<button class="note-row" onclick={handleClick}>
	<span class="note-row-title">{titleText}</span>
	<span class="note-row-preview">{props.note.preview}</span>
	<span class="note-row-meta">
		<span class="note-row-date">{dateText}</span>
		{#if isShared}
			<z-icon class="note-row-shared" name="users" size="sm" aria-label="Shared with you"></z-icon>
		{/if}
		{#each props.note.tags as tag (tag)}
			<z-badge size="sm" tone="secondary">{tag}</z-badge>
		{/each}
	</span>
</button>
