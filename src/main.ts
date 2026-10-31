import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import { installUiSounds } from './ui/uiSounds'

installUiSounds()
createApp(App).mount('#app')
