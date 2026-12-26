import '@fontsource-variable/golos-text';
import './styles/base.css'; // базовые стили раньше компонентных — компоненты переопределяют их, а не наоборот
import { createApp } from 'vue';
import App from './App.vue';

createApp(App).mount('#root');
