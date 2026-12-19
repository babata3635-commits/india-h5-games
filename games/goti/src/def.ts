/** Goti Raja 的展示数据：座位颜色、对手名字和头像。 */
export const GAME_ID = 'goti';
export const ATLAS = 'goti';
/** 颜色 0..3 = 红 绿 黄 蓝（与 logic/board.ts 一致）。 */
export const COLOR_HEX = [0xe8423f, 0x2fae66, 0xffc23c, 0x3a8dde];
export const COLOR_CSS = ['#E8423F', '#2FAE66', '#FFC23C', '#3A8DDE'];
/** 对手：头像帧 av_1..av_5 + 名字（专有名词，英语/印地语共用拉丁拼写）。 */
export const RIVALS = [
  { av: 'av_1', name: 'Pinky' },
  { av: 'av_2', name: 'Bablu' },
  { av: 'av_3', name: 'Dadi' },
  { av: 'av_4', name: 'Munni' },
  { av: 'av_5', name: 'Rocky' },
];
export const HUMAN_AV = 'av_0';
/** 每局可用道具上限。 */
export const MAX_REROLL = 5;
export const MAX_SHIELD = 2;
export const MAX_REVIVE = 2;
export const SAVE_KEY = 'goti:save';
