import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import 'lenis/dist/lenis.css';
import './styles/global.css';
import { App } from './App';

const root = document.querySelector<HTMLElement>('#app');
const canvas = document.querySelector<HTMLCanvasElement>('#gl');

if (root && canvas) {
  const app = new App(root, canvas);
  void app.start();
  // Dev only: dispose the WebGL context, audio graph and listeners on hot reload.
  import.meta.hot?.dispose(() => app.destroy());
}
