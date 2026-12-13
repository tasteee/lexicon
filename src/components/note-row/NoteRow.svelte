<script lang="ts">
	import { openNote } from '../../notes/notes-state.svelte'
	import type { NoteT } from '../../notes/notes-data'
	import './note-row.css'

	type NoteRowPropsT = {
		note: NoteT
	}

	const props: NoteRowPropsT = $props()
	const hasTitle = $derived(props.note.title.trim() !== '')
	const titleText = $derived(hasTitle ? props.note.title : 'Untitled')

	const handleClick = () => {
		openNote(props.note.id)
	}
</script>

<button class="note-row" onclick={handleClick}>
	<span class="note-row-title">{titleText}</span>
	<span class="note-row-preview">{props.note.preview}</span>
	<span class="note-row-meta">
		<span class="note-row-date">{props.note.date}</span>
		{#each props.note.tags as tag (tag)}
			<z-badge size="sm" tone="secondary">{tag}</z-badge>
		{/each}
	</span>
</button>
