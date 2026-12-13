<script lang="ts">
	import './color-dot.css'

	type ColorDotPropsT = {
		color: string
		label: string
		onpick: () => void
	}

	const props: ColorDotPropsT = $props()
	const isClear = $derived(props.color === 'Clear')
	const className = $derived(`color-dot is${props.color}`)
</script>

<button class={className} aria-label={props.label} onclick={props.onpick}>
	{#if isClear}
		<z-icon name="x" size="sm"></z-icon>
	{/if}
</button>
