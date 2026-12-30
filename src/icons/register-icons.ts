import { registerIconLibrary } from '@tasteee/zest'

// Phosphor's raw SVGs, bundled at build time. Only the
// icons the app names end up in the bundle.
const regularIcons = import.meta.glob<string>(
	[
		'/node_modules/@phosphor-icons/core/assets/regular/{arrow-square-out,arrows-clockwise,caret-left,check,circle-half,copy,dots-three,google-logo,image,link,link-break,list-bullets,magnifying-glass,megaphone,minus,music-notes,note-pencil,palette,play,plus,push-pin,quotes,share-fat,sign-out,text-aa,text-b,text-italic,text-strikethrough,text-underline,trash,user-circle,user-plus,users,video,x}.svg'
	],
	{ query: '?raw', import: 'default', eager: true }
)

const fillIcons = import.meta.glob<string>(
	['/node_modules/@phosphor-icons/core/assets/fill/{play,push-pin}-fill.svg'],
	{ query: '?raw', import: 'default', eager: true }
)

type IconMapT = Record<string, string>

// Turns ".../regular/push-pin.svg" into "push-pin" and
// ".../fill/push-pin-fill.svg" into "push-pin".
const getIconName = (filePath: string): string => {
	const fileName = filePath.split('/').pop() ?? ''
	const baseName = fileName.replace('.svg', '')
	return baseName.replace(/-fill$/, '')
}

const buildIconMap = (modules: Record<string, string>): IconMapT => {
	const iconMap: IconMapT = {}

	for (const filePath of Object.keys(modules)) {
		const iconName = getIconName(filePath)
		iconMap[iconName] = modules[filePath] ?? ''
	}

	return iconMap
}

const buildResolver = (iconMap: IconMapT) => {
	return (iconName: string): string => iconMap[iconName] ?? ''
}

// Called from main.ts. The default library holds the
// regular weight. The "fill" library holds solid faces.
export const registerNoteIcons = () => {
	const regularIconMap = buildIconMap(regularIcons)
	const fillIconMap = buildIconMap(fillIcons)
	registerIconLibrary('default', { resolver: buildResolver(regularIconMap) })
	registerIconLibrary('fill', { resolver: buildResolver(fillIconMap) })
}
