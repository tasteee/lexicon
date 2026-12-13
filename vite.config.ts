import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

// Relative paths, so the build works from a GitHub Pages
// subfolder like /lexicon/.
export default defineConfig({
	plugins: [svelte()],
	base: './'
})
