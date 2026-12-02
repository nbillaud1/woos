import './styles/main.css';
import { createStage } from './three/stage.js';
import { loadFont } from './three/word3d.js';
import { initApp } from './ui/app.js';

const q = new URLSearchParams(location.search);
// ?word= : dev uniquement, lance une partie où chaque tour affiche ce mot (ÉTÉ, CORAZÓN, 12 lettres…)
const forcedWord = (import.meta.env.DEV && q.get('word')) || null;

const stage = createStage(document.getElementById('bg'), document.getElementById('slot'), { showFps: q.has('fps') });
stage.start();
loadFont().then((f) => { stage.setFont(f); document.dispatchEvent(new Event('woos:font')); }).catch((e) => console.error('font', e));
initApp({ stage, debug: q.has('debug'), forcedWord });
