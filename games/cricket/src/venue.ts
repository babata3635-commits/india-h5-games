import Phaser from 'phaser';

/** 四个场地共用一张街景，用色调和地面颜色区分（内容组以后可以换成独立背景）。 */
const VENUES: Record<string, { tint: number; sky: number; ground: number }> = {
  'cricket.venue.gully': { tint: 0xffffff, sky: 0x8fd8f3, ground: 0xc9b59b },
  'cricket.venue.rooftop': { tint: 0xffd2a6, sky: 0xf7b27a, ground: 0xb99a84 },
  'cricket.venue.beach': { tint: 0xfff3c9, sky: 0x8fe0ea, ground: 0xe6d09a },
  'cricket.venue.maidan': { tint: 0xd8f5c4, sky: 0x86d6c0, ground: 0x93bf73 },
};

export function pitchLine(scene: Phaser.Scene) {
  return Math.round(scene.scale.height * 0.69);
}

/** 画背景，返回球场地面线（球员脚的位置）。 */
export function drawVenue(scene: Phaser.Scene, venue?: string) {
  const { width: W, height: H } = scene.scale;
  const v = VENUES[venue ?? ''] ?? VENUES['cricket.venue.gully']!;
  const pitchY = pitchLine(scene);
  const s = 1.5;
  const top = pitchY - 662 * s;
  scene.add.rectangle(0, 0, W, H, v.sky).setOrigin(0).setDepth(-100);
  scene.add
    .rectangle(0, pitchY, W, H - pitchY, v.ground)
    .setOrigin(0)
    .setDepth(-99);
  scene.add
    .image(W / 2, top, 'bg_gully')
    .setOrigin(0.5, 0)
    .setScale(s)
    .setTint(v.tint)
    .setDepth(-98);
  // 太阳光晕
  scene.add
    .image(W * 0.82, Math.max(120, top + 60), 'fx-glow')
    .setScale(1.6)
    .setAlpha(0.55)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(-97);
  return pitchY;
}
