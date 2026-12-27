// The live 3D watch for another page on the same address:
//   const { mountLive } = await import('/norvane-watch-site/embed/watch.js');
//   const live = await mountLive(box, slider, calm, room); live.wear('silver');
// box: an element with a size. slider: a range input from 0 to 100. calm: true for less motion.
// room: returns the box size and the free part of it, { w, h, top, bottom, left }, in pixels.
export { mountLive } from './live.js';