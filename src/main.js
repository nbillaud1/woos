import './styles/main.css';
import { createStage } from './three/stage.js';
import { loadFont } from './three/word3d.js';

// ?word= : dev uniquement, pour vérifier l'ajustement (ÉTÉ, CORAZÓN, 12 lettres…)
const word = (import.meta.env.DEV && new URLSearchParams(location.search).get('word')) || 'NUIT';
const slot = document.getElementById('slot');
slot.setAttribute('aria-label', `Mot à trouver : ${word}`);

const stage = createStage(document.getElementById('bg'), slot);
stage.setWord(word);
stage.start();
loadFont().then((f) => stage.setFont(f)).catch((e) => console.error('font', e));
