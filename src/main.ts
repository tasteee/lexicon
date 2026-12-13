import '@tasteee/zest/ink.css'
import '@tasteee/zest/fonts.css'
import './styles/base.css'
import './styles/note-content.css'
import '@tasteee/zest'
import { initTheme } from '@tasteee/zest'
import { mount } from 'svelte'
import App from './App.svelte'
import { registerNoteIcons } from './icons/register-icons'

registerNoteIcons()
initTheme()

const appElement = document.getElementById('app')
if (!appElement) throw new Error('Missing element: #app')

mount(App, { target: appElement })
