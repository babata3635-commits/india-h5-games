// 首页还没做好的模块的开关。做好对应接口和弹窗后改成 true（或接后台设置）。
// 没做好之前不显示入口，免得玩家点了没反应。
import { SERVER_WALLET } from "./server-wallet";

/** 任务大厅入口（第 3 批：每日登录、看视频、邀请好友）。任务都在 sun-api 上，本地钱包模式不显示。 */
export const TASK_HALL = SERVER_WALLET;
/** 游戏记录榜（第 5 批：取代消耗榜） */
export const RECORD_BOARD = false;
