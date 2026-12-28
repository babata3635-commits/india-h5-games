import mon from '../assets/late/kancha_mon.webp?url';
import monJson from '../assets/late/kancha_mon.json?url';
import ch2 from '../assets/late/kancha_ch2.webp?url';
import ch2Json from '../assets/late/kancha_ch2.json?url';
import bg2 from '../assets/late/bg_kancha_2.webp?url';
import bg3 from '../assets/late/bg_kancha_3.webp?url';
import bg4 from '../assets/late/bg_kancha_4.webp?url';
import { LatePacks } from '../../_kit/src/latepack';

export const MON = 'kancha_mon';
export const CH2 = 'kancha_ch2';

/** 怪物包第 6 关起必须有；背景和第二章的图下不到就用第一章的顶上。 */
export const LATE = new LatePacks([
  { id: 'mon', need: 6, pre: 1, atlases: { [MON]: [mon, monJson] } },
  { id: 'bg2', need: 26, pre: 20, optional: true, images: { bg_kancha_2: bg2 } },
  {
    id: 'ch2',
    need: 51,
    pre: 44,
    optional: true,
    atlases: { [CH2]: [ch2, ch2Json] },
    images: { bg_kancha_3: bg3 },
  },
  { id: 'bg4', need: 76, pre: 70, optional: true, images: { bg_kancha_4: bg4 } },
]);

/** 每 25 关换一张背景；没下到就用原来的。 */
export function bgOf(game: Phaser.Game, stage: number) {
  for (let k = Math.min(4, Math.ceil(stage / 25)); k > 1; k--)
    if (game.textures.exists(`bg_kancha_${k}`)) return `bg_kancha_${k}`;
  return 'bg_kancha';
}
