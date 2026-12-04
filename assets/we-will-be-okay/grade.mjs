// The drawings and the rooftop's painted sky are already display-referred. Finish
// those and the ACES-rendered geometry together, after both sides of a cut meet.
const W = 1280, H = 720;
const LOOKS = {
  rain: ['#bbc3bd', '#608493', '#354765'],
  split: ['#efce9e', '#91999d', '#40596d'],
  sun:  ['#ffcd8d', '#bb9f91', '#3c6683'],
  dawn: ['#ffc2a4', '#c198ac', '#465879'],
};

// Strength follows the musical phrase. Keep weather splits neutral at the
// print stage so each location's key and the draggable seam carry the contrast.
const CUES = [
  [0, 'rain'], [83.42, 'split'], [91.402, 'rain'], [102.65, 'split'],
  [114.239, 'rain'], [121.372, 'sun'], [139.18, 'rain'], [211.387, 'sun'],
  [226.387, 'rain'], [237.637, 'sun'], [251.6, 'dawn'], [256.387, 'rain'], [263.887, 'dawn'],
];

export function createGrade(ctx) {
  const veils = {};
  for (const [name, [key, mid, edge]] of Object.entries(LOOKS)) {
    const veil = ctx.createRadialGradient(790, 267, 50, 665, 305, 840);
    veil.addColorStop(0, key);
    veil.addColorStop(.62, mid);
    veil.addColorStop(1, edge);
    veils[name] = veil;
  }
  // Threshold in a small, fixed-size buffer. Its blur radius is in film units
  // at either delivery resolution. The full 4K frame stays on the GPU.
  const glow = document.createElement('canvas');
  glow.width = 192;
  glow.height = 108;
  const small = glow.getContext('2d', { alpha: false });
  const halo = document.createElement('canvas');
  halo.width = glow.width;
  halo.height = glow.height;
  const diffusion = halo.getContext('2d', { alpha: false });
  return {
    // print: how much of the frame the cinematic print covers; it brings its own bloom.
    draw(time, print = 0) {
      let cue = CUES.length - 1;
      while (cue > 0 && time < CUES[cue][0]) cue--;
      const [start, look] = CUES[cue];
      const fade = Math.min(1, (time - start) / 1.2);
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      if (cue && fade < 1) {
        ctx.globalAlpha = .53 * (1 - fade);
        ctx.fillStyle = veils[CUES[cue - 1][1]];
        ctx.fillRect(0, 0, W, H);
      }
      ctx.globalAlpha = .53 * (cue ? fade : 1);
      ctx.fillStyle = veils[look];
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#091222';
      ctx.fillRect(0, 0, W, H);

      // brightness(.62) then contrast(8) starts transmitting around .71,
      // reaching half strength at .81. Two scales give a core and a warm halo.
      small.filter = 'brightness(.62) contrast(8)';
      small.drawImage(ctx.canvas, 0, 0, glow.width, glow.height);
      // Blur leaves the buffer's edges partly transparent; clear so no previous frame shows through.
      diffusion.clearRect(0, 0, halo.width, halo.height);
      diffusion.filter = 'blur(2px)';
      diffusion.drawImage(glow, 0, 0);
      diffusion.filter = 'blur(5px) sepia(.7)';
      diffusion.globalAlpha = .48;
      diffusion.drawImage(glow, 0, 0);
      diffusion.globalAlpha = 1;
      ctx.globalAlpha = .30 * (1 - .8 * print);
      ctx.drawImage(halo, 0, 0, W, H);
      ctx.restore();
    },
    dispose() {
      glow.width = glow.height = halo.width = halo.height = 0;
    },
  };
}
