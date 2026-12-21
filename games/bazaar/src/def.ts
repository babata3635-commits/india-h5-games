import Phaser from 'phaser';
import { type StageGameDef } from '../../_kit/src/stageui';
import { ENDLESS_FROM } from './logic/stage';

/** 占位：主页的定义。正式美术接入时重写。 */
export const DEF: StageGameDef = {
  gameId: 'bazaar',
  atlas: 'ui',
  bg: 'bg_bazaar',
  title: ['Bazaar', 'Jodi'],
  party: true,
  endlessFrom: ENDLESS_FROM,
  tint: 0x3a1a08,
  showcase(_scene: Phaser.Scene, _y: number) {
    // 占位：之后放牌面展示
  },
};
