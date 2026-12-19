import Phaser from 'phaser';

/** 每个场地一张独立背景（1024×768，球道中线都在图上 y=662），sky/ground 用来填满背景图以外的区域。 */
const VENUES: Record<string, { bg: string; sky: number; ground: number }> = {
  'cricket.venue.gully': { bg: 'bg_gully', sky: 0x8fd8f3, ground: 0xc9b59b },
  'cricket.venue.rooftop': { bg: 'bg_rooftop', sky: 0xf7a072, ground: 0xb99a84 },
  'cricket.venue.beach': { bg: 'bg_beach', sky: 0x7fd8ee, ground: 0xe6d09a },
  'cricket.venue.maidan': { bg: 'bg_maidan', sky: 0x86d6e8, ground: 0x93bf73 },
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
    .image(W / 2, top, v.bg)
    .setOrigin(0.5, 0)
    .setScale(s)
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
