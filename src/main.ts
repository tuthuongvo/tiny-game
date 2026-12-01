import './style.css';
import { Game } from './game/game';
import { t } from './ui/i18n';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;

try {
  new Game(canvas, ui).start();
} catch (err) {
  console.error(err);
  const p = document.createElement('p');
  p.className = 'fatal';
  p.textContent = t('webglError');
  ui.replaceChildren(p);
}
