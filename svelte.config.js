import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'

// Zest's elements are real buttons inside their shadow
// root, so these two a11y checks misfire on them.
const zestFalsePositiveCodes = ['a11y_click_events_have_key_events', 'a11y_no_static_element_interactions']

const checkIsZestFalsePositive = (warning) => {
	const isListedCode = zestFalsePositiveCodes.includes(warning.code)
	const isZestElement = warning.message.includes('`<z-')
	return isListedCode && isZestElement
}

export default {
	preprocess: vitePreprocess(),
	compilerOptions: {
		warningFilter: (warning) => !checkIsZestFalsePositive(warning)
	}
}
