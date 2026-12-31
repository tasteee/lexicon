import '@tasteee/zest/ink.css'
import '@tasteee/zest/fonts.css'
import './styles/base.css'
import './styles/note-content.css'
import '@tasteee/zest'
import { initTheme } from '@tasteee/zest'
import { mount } from 'svelte'
import App from './App.svelte'
import { registerNoteIcons } from './icons/register-icons'
import { registerMediaElement } from './media/media-element'
import { loadAccount } from './sync/account-state.svelte'

registerNoteIcons()
registerMediaElement()
initTheme()
loadAccount()

const appElement = document.getElementById('app')
if (!appElement) throw new Error('Missing element: #app')

mount(App, { target: appElement })
