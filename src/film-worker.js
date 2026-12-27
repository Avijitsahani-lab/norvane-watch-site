// Background thread for the film: unpacking and drawing pictures here leaves the page free to scroll.
import { createReel } from './film-core.js';

self.onmessage = ({ data }) => {
  if (data.canvas) self.reel = createReel(data.canvas, data, (on) => self.postMessage(on));
  else if (data.size) self.reel.size(...data.size);
  else self.reel.to(data.p);
};