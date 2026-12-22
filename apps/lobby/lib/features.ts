// 首页模块的开关。改成 false 就不显示入口。
import { SERVER_WALLET } from "./server-wallet";

/** 任务大厅入口（第 3 批：每日登录、看视频、邀请好友）。任务都在 sun-api 上，本地钱包模式不显示。 */
export const TASK_HALL = SERVER_WALLET;
/** 游戏记录榜（第 5 批：取代消耗榜）。电脑端横幅右侧那一块不看这个开关（原来就是消耗榜的位置）。 */
export const RECORD_BOARD = true;
