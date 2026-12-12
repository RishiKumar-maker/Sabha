// IceStatue.js
// The "frozen" look: a see-through block of ice around the kid, with a few twinkling sparkles.
// Placeholder art drawn in code. Stage 6 swaps it for real sprites and particles.

export class IceStatue {
  // x, y = the kid's feet
  constructor(scene, x, y) {
    // The ice block is drawn once, around (0, 0) = the feet, and then just moved
    this.block = scene.add.graphics();
    const g = this.block;
    g.fillStyle(0x9fdcff, 0.3);
    g.fillRoundedRect(-18, -56, 36, 60, 9);
    g.lineStyle(2, 0xeaf9ff, 0.9);
    g.strokeRoundedRect(-18, -56, 36, 60, 9);
    g.lineStyle(2, 0xffffff, 0.7);                       // shiny streaks
    g.lineBetween(-11, -48, -11, -24);
    g.lineBetween(-7, -50, -7, -42);
    g.fillStyle(0xdff4ff, 0.85);                         // chips of ice on the ground
    g.fillTriangle(-23, 5, -16, -4, -10, 5);
    g.fillTriangle(11, 5, 17, -3, 24, 5);

    // Three sparkles (a little plus sign), each twinkling at its own pace
    this.sparks = [
      { dx: -12, dy: -46, phase: 0 },
      { dx: 11, dy: -32, phase: 2.1 },
      { dx: -3, dy: -14, phase: 4.2 },
    ].map((s) => {
      const gfx = scene.add.graphics();
      gfx.fillStyle(0xffffff, 1);
      gfx.fillRect(-1, -5, 2, 10);
      gfx.fillRect(-5, -1, 10, 2);
      return { ...s, gfx };
    });
    this.setPosition(x, y);
  }

  setPosition(x, y) {
    this.block.setPosition(x, y).setDepth(y + 0.2);       // just in front of the kid
    for (const s of this.sparks) s.gfx.setPosition(x + s.dx, y + s.dy).setDepth(y + 0.3);
  }

  // Call every frame with the scene time (ms)
  update(time) {
    for (const s of this.sparks) {
      const wave = 0.5 + 0.5 * Math.sin(time / 260 + s.phase);
      s.gfx.setAlpha(wave).setScale(0.6 + wave * 0.6);
    }
  }

  setVisible(v) {
    this.block.setVisible(v);
    for (const s of this.sparks) s.gfx.setVisible(v);
  }

  destroy() {
    this.block.destroy();
    for (const s of this.sparks) s.gfx.destroy();
  }
}
