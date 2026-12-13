// Zest 2.0.0-rc.1 exports registerIconLibrary from its
// runtime but ships no type for it, so it is typed here.
declare module '@tasteee/zest' {
	export type IconLibraryT = {
		resolver: (iconName: string) => string | Promise<string>
		mutator?: (svgElement: SVGElement) => void
	}

	export const registerIconLibrary: (libraryName: string, library: IconLibraryT) => void
}

export {}
