/** Carrom Adda 的展示数据：对手名字和头像、道具上限、存档键。 */
export const GAME_ID = 'carrom';
export const ATLAS = 'carrom';
/** 对手：头像帧 av_1..av_5 + 名字（专有名词，英语/印地语共用拉丁拼写）。按段位轮换。 */
export const RIVALS = [
  { av: 'av_1', name: 'Pinky' },
  { av: 'av_2', name: 'Chacha' },
  { av: 'av_4', name: 'Sonu' },
  { av: 'av_5', name: 'Rocky' },
  { av: 'av_3', name: 'Dadi' },
];
export const HUMAN_AV = 'av_0';
/** 每局可用道具上限。 */
export const MAX_HINT = 5;
export const MAX_UNDO = 3;
export const MAX_REVIVE = 2;
export const SAVE_KEY = 'carrom:save';
/** 棋盘图：台面 1000（逻辑坐标）+ 两边各 56 的木框。 */
export const BOARD_IMG = 1112;
