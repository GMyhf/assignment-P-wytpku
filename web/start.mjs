import { compute } from './compute.mjs';
import { start } from './app.mjs';

if (typeof document === 'undefined') {
  self.onmessage = (event) => self.postMessage(compute(event.data));
} else {
  start();
}
