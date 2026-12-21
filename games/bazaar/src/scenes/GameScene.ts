import Phaser from 'phaser';
import { Bazaar } from '../logic/board';
import { makeStage } from '../logic/stage';

/** 占位场景：只证明逻辑能跑起来。正式画面之后重写。 */
export class GameScene extends Phaser.Scene {
  constructor() {
    super('Game');
  }

  create() {
    const g = new Bazaar(makeStage(1));
    const { width: W, height: H } = this.scale;
    this.add
      .text(W / 2, H / 2, `Bazaar Jodi\n${g.remaining} tiles · ${g.kinds.length} kinds`, {
        fontSize: '40px',
        color: '#fff4dc',
        align: 'center',
      })
      .setOrigin(0.5);
  }
}
