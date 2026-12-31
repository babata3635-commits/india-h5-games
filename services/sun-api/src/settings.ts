// 运营设置：存在 app_settings 表（key → JSON），后台「运营设置」页修改。
// 读的时候和默认值合并，所以表里没有、或只存了一部分字段都没关系。
import { bad } from './errors';

export interface BonusSettings {
  /** 游客第一次启动游戏送的 Sun（每个账号一次） */
  guestStart: number;
  /** 注册（游客升级或新注册）送的 Sun（每个账号一次） */
  register: number;
  /** 同一个 IP 每天最多领几次（两种奖励分别计） */
  perIpPerDay: number;
  /**
   * 用户名（ID + 密码）注册：同一台设备一共最多建几个号，0 = 不限。手机、电脑（每个浏览器）各算一台。
   * 谷歌、邮箱、手机验证码注册不受限（用户 12-23 定）。游客升级成注册账号也算一个。
   */
  pwSignupPerDevice: number;
  /** 用户名注册：同一个 IP（IPv6 按 /64）每天最多建几个号，0 = 不限（默认关：印度手机网络很多人共用 IP） */
  pwSignupPerIp: number;
}

/**
 * 商家自己的像素：这条广告的展示、点击由大厅用图片请求发到商家那边（apps/lobby/lib/partner-pixel.ts，
 * docs/contracts/promo-stats.md「商家像素」）。都可以空着。
 */
export interface PartnerPixel {
  /** Meta 像素 ID */
  meta: string;
  /** 事件名，空 = 默认（SunQQAdView / SunQQAdClick） */
  viewEvent: string;
  clickEvent: string;
  /** 附带的参数 key=value&key2=value2 */
  params: string;
  /** 其他平台：商家给的展示 / 点击追踪网址 */
  viewUrl: string;
  clickUrl: string;
}

export interface AdCreative {
  id: string;
  /** 图片地址（https） */
  image: string;
  /** 点击跳转（https，可空） */
  link: string;
  weight: number;
  enabled: boolean;
  /** 投放这条广告的商家（后台填的名字，用来按商家汇总展示/点击给商家报数；空 = 自家广告） */
  advertiser?: string;
  pixel?: PartnerPixel;
}

export interface AdSettings {
  enabled: boolean;
  /** 弹窗时机：进游戏前 / 一局结束后 */
  onEnterGame: boolean;
  onGameOver: boolean;
  /** 注册用户也看广告 */
  showToRegistered: boolean;
  /** 两次弹窗至少间隔多少秒 */
  minIntervalSec: number;
  /** 每人每天最多弹几次 */
  maxPerDay: number;
  /** 几秒后才能关 */
  closeAfterSec: number;
  /** 广告来源：自己的图片广告，或第三方广告代码（放在隔离的 iframe 里运行） */
  source: 'images' | 'code';
  creatives: AdCreative[];
  /** 第三方广告代码（HTML/JS），source = code 时用 */
  code: string;
}

/**
 * 人气展示（用户 12-21 要求「让站点看起来热闹」）：大厅按这里的范围显示在线人数、
 * 每款自研游戏「正在玩」人数和首页动态滚动条。数字在大厅按印度时间和分钟算出来（不写库），
 * 不碰账本、余额、排行榜（排行榜按名次发奖励 Key，必须是真实数据）。默认关。
 */
export interface HypeSettings {
  enabled: boolean;
  /** 全站在线人数：凌晨接近下限，晚上 9 点左右接近上限 */
  onlineMin: number;
  onlineMax: number;
  /** 自研游戏卡片上显示「N 人在玩」（按在线人数分到各游戏） */
  perGame: boolean;
  /** 首页动态滚动条（某某刚通过第几关、升到什么军衔），不含竞猜输赢 */
  ticker: boolean;
  /** 记录榜人气（单独开关，不受 enabled 影响）：在记录榜里混入虚拟玩家，只展示 */
  records: boolean;
  /** 每款游戏的虚拟玩家人数（1–10） */
  recordBots: number;
  /** 闯关游戏里虚拟第一名最终到第几关（关数少的游戏按各自上限） */
  recordTopLevel: number;
}

/** 广告像素和服务端回传（埋点见 tracking.ts）。ID 都是公开的；回传用的密钥放在 Worker secret 里，不在这里。 */
export interface TrackingSettings {
  /** 总开关：关掉时大厅不加载任何像素，也不回传（自己的埋点统计照常） */
  enabled: boolean;
  /** Meta（Facebook/Instagram）像素 ID，纯数字 */
  metaPixelId: string;
  /** GA4 衡量 ID，例如 G-ABC123XYZ */
  ga4Id: string;
  /** Google Ads 转化 ID，例如 AW-123456789 */
  googleAdsId: string;
  /** Google Ads 转化标签：注册 / 兑换 Key / 玩满 3 局（在 Google Ads 建转化操作后拿到） */
  googleAdsSignupLabel: string;
  googleAdsRedeemLabel: string;
  googleAdsEngagedLabel: string;
  /** TikTok 像素代码，例如 C1ABCDEF2GHIJK3LMNOP */
  tiktokPixelId: string;
  /** 服务端回传（Meta CAPI / TikTok Events API / GA4 Measurement Protocol）。还要在 Worker 里设对应密钥 */
  serverSide: boolean;
  /** Meta 事件管理工具里的测试代码（TEST12345），填了回传事件只进“测试事件”页，联调用，上线清空 */
  metaTestCode: string;
  /** TikTok 测试事件代码，同上 */
  tiktokTestCode: string;
}

/**
 * 游戏界面挂屏广告：手机端游戏上方一条横幅，电脑端竖屏游戏左侧一个竖幅（右侧是其他游戏卡片）。
 * 两组图都没配时大厅放自家游戏的图（推荐其他游戏），所以默认就是开的。竞猜游戏页不放。
 */
export interface BannerSettings {
  enabled: boolean;
  /** 注册用户也显示 */
  showToRegistered: boolean;
  /** 多张图时轮播间隔（秒） */
  rotateSec: number;
  /** 手机端顶部横幅（640×100） */
  creatives: AdCreative[];
  /** 电脑端左侧竖幅（300×600） */
  side: AdCreative[];
}

/**
 * 节日活动·砸金蛋（docs/contracts/festival.md）。后台「节日活动」页修改。默认关：关着时大厅不显示入口。
 * 玩家玩完几局得一把锤子，砸一次金蛋按概率出一个奖。阳光奖当场进钱包。
 */
export interface FestivalPrize {
  id: string;
  nameEn: string;
  nameHi: string;
  /** sun = 阳光，当场进钱包；item = 实物，中奖后玩家填收货信息，后台发货（amount 固定 0，必须设库存） */
  /** sun 阳光（自动进钱包）；item 实物（填收货地址）；digital 线上奖品，如会员、话费（只填要充值的账号） */
  kind: 'sun' | 'item' | 'digital';
  amount: number;
  /** 概率（百分比，最多两位小数）。所有奖加起来必须是 100 */
  pct: number;
  /** 整期活动最多出几个。0 = 不限 */
  stock: number;
  /** 大奖：大厅里用更隆重的动画 */
  big: boolean;
  /** 兑奖链接（可空）：填了的话，中奖贺卡上的「领奖」按钮打开它。只告诉中奖的人，不放进公开的奖品表 */
  claimUrl?: string;
  /**
   * 线上奖品用 Bitrefill 发放时的商品（可空）：Bitrefill 商品 id（如 jio-india）和面额
   * （固定面额填 package_id，如 jio-india<&>199；任意面额的填数字）。只在后台用，不给玩家。
   */
  bitrefillProduct?: string;
  bitrefillPackage?: string;
}
/** Bitrefill 商品 id / 面额：空，或不含空白的短字符串 */
function bitrefillOf(v: unknown, at: string): string {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return String(v);
  if (typeof v !== 'string' || v.trim().length > 120 || /\s/.test(v.trim()))
    throw bad(`${at} must be a Bitrefill id without spaces (up to 120 characters)`);
  return v.trim();
}
/** 兑奖链接：空，或一个 https:// 网址（最长 300 字） */
function claimUrlOf(v: unknown, at: string): string {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v !== 'string' || v.length > 300)
    throw bad(`${at} must be a link up to 300 characters`);
  const url = v.trim();
  let ok = false;
  try {
    ok = new URL(url).protocol === 'https:';
  } catch {
    ok = false;
  }
  if (!ok) throw bad(`${at} must start with https://`);
  return url;
}

/**
 * 未砸中展示奖品：砸开一个蛋后，其余五个暗色的蛋里显示什么。只管展示，不影响中奖结果和概率。
 * 空着时大厅显示奖池里别的奖。
 */
export interface FestivalShow {
  kind: 'sun' | 'gift';
  nameEn: string;
  nameHi: string;
  /** kind = sun 时的阳光数量 */
  amount: number;
}

export interface FestivalSettings {
  enabled: boolean;
  /** 这一期的编号。换一期（换编号）后库存、次数、记录都从头算 */
  eventId: string;
  titleEn: string;
  titleHi: string;
  /** 起止时间（毫秒，服务器时间）。0 = 不限 */
  startAt: number;
  endAt: number;
  /** 每玩完几局得一把锤子 */
  playsPerHammer: number;
  /** 当天玩完第 1 局先给 1 把，之后每 playsPerHammer 局再给 1 把（12-26 用户定：新来的人玩一局金蛋就亮数字） */
  firstPlayHammer: boolean;
  /** 每看完几条任务大厅的视频得一把锤子。0 = 看视频不给 */
  videosPerHammer: number;
  /** 每天靠玩游戏最多得几把（含首局先给的那把）。0 = 不限 */
  playHammersPerDay: number;
  /** 每天靠看视频最多得几把。0 = 不限 */
  videoHammersPerDay: number;
  /** 每天转发一次给几把。0 = 转发不给 */
  shareHammers: number;
  /** 每天白送几把（不用玩） */
  freeHammers: number;
  /** 每人每天最多砸几次 */
  hammersPerDay: number;
  registeredOnly: boolean;
  /** 同一台设备每天只有一个账号能砸 */
  oneDevice: boolean;
  /** 全站每天最多发多少阳光。到了以后只出保底奖。0 = 不限 */
  dailyBudget: number;
  /** 每人每天最多中几个实物/线上奖品（加起来算）。中满后当天只出保底阳光。阳光奖不受限。0 = 不限 */
  prizesPerDay: number;
  /** 同一个 IP（IPv6 按 /64）最多中几个实物/线上奖品，不管换几个账号。中满后只出保底阳光，直到重置。0 = 不限 */
  ipPrizes: number;
  /** 同一个 IP 最后一次中奖品后，过几天把上面的计数清零 */
  ipPrizeDays: number;
  /** 测试账号（玩家 ID）：活动关着、没到时间也能看到入口并真的砸 */
  testIds: string[];
  prizes: FestivalPrize[];
  /** 未砸中展示奖品（可空） */
  showcase: FestivalShow[];
}

/**
 * 经营参数（经营核心 v2，docs/contracts/economy-v2.md）：开局费、阳光桶、每日登录、经验。
 * 后台「经营参数」页修改，立即生效。
 */
export interface EconomySettings {
  /** 每开一局收多少 Sun（先扣阳光桶，不够的扣钱包）。0 = 不收 */
  playFee: number;
  /** 每个账号（含游客）前几局免费 */
  freeRounds: number;
  /** 开局后多少秒内可以退还（加载失败、误点） */
  refundSec: number;
  /** 玩不满这么多秒的局不给「玩完一局」经验 */
  minPlaySec: number;
  /** 阳光桶基础上限（军衔越高在这上面加得越多，见 packages/sun-vip 的 RANKS） */
  bucketCap: number;
  /** 阳光桶每分钟恢复多少 */
  bucketPerMin: number;
  /** 每日登录奖励（只给注册账号）。0 = 关闭 */
  dailyLogin: number;
  /** 每花 1000 Sun 得多少经验（开局费、道具、竞猜下注同样对待） */
  xpPer1000: number;
  xpFinish: number;
  xpRecord: number;
  xpFirstDaily: number;
  /** 不收开局费的游戏（竞猜类：本来就是下注玩法） */
  feeExempt: string[];
  /** 好友对战：是否收开局费、是否给经验（用户定：都不） */
  partyFee: boolean;
  partyXp: boolean;
}

/**
 * 游戏记录榜（改版第 5 批，docs/contracts/records.md）。后台「记录榜」页修改。
 * 先放 12 款（用户 12-22 定"先 12 款，以后按热门调整"）。by = 按什么排：
 * level = 最高关（闯关类、段位类），score = 最高分（单局得分可比的），
 * time = 最快用时（越小越好，游戏要上报 timeMs；克朗棋 = 困难档经典局获胜，赛车 = 第 1 关赛道过关）。
 */
export interface RecordGame {
  id: string;
  by: 'level' | 'score' | 'time';
}
/** 会上报获胜用时的游戏，只有它们能按 time 排 */
export const TIME_GAMES: readonly string[] = ['carrom', 'sadak'];
/**
 * 按关卡排的榜封顶（只改显示和排序，不动 game_bests 里的数据）。
 * 闯关游戏从 999 关改成 100 关后，老玩家打到 300 关的记录会一直压在榜首；
 * 加上这一行后，榜上最多显示到封顶值（= 全通关），同样全通关的按先达到的排。
 * 每款等自己的 100 关上线时，在同一个 PR 里加一行，例如 `qila: 100`。docs/contracts/records.md。
 */
export const LEVEL_CAPS: Record<string, number> = {
  qila: 100,
  bagh: 100,
  kancha: 100,
  jod: 100,
  bazaar: 100,
};
/** 这个榜的关卡封顶值；不按关卡排或没封顶时为 undefined。 */
export const levelCapOf = (game: RecordGame): number | undefined =>
  game.by === 'level' ? LEVEL_CAPS[game.id] : undefined;
export interface RecordsSettings {
  games: RecordGame[];
  /** 每个榜显示前几名 */
  topN: number;
  /**
   * 阳光消耗榜停止结算的时间（ms，印度时间某天 0 点）。0 = 还没停。
   * 到点时最后结算一次日榜和周榜（周榜只算到这个时间），之后不再发奖。迁移 0028 设为跑迁移当天结束。
   */
  spendStopAt: number;
}

export const DEFAULT_RECORD_GAMES: RecordGame[] = [
  { id: 'jet', by: 'score' },
  { id: 'sadak', by: 'time' },
  { id: 'carrom', by: 'time' },
  { id: 'chakka', by: 'score' },
  { id: 'bhoot', by: 'level' },
  { id: 'shaadi', by: 'level' },
  { id: 'bazaar', by: 'level' },
  { id: 'qila', by: 'level' },
  { id: 'bagh', by: 'level' },
  { id: 'kancha', by: 'level' },
  { id: 'jod', by: 'level' },
  { id: 'blocks', by: 'score' },
];

/** 一条系统通知（文字都按纯文本显示）。英文、印地语至少填一种，缺的那种大厅用另一种代替。 */
export interface NoticeItem {
  id: string;
  enabled: boolean;
  /** 插播：玩家打开首页（或通知刚发布）时立刻显示一次，之后照常排队轮播 */
  cutIn: boolean;
  textEn: string;
  textHi: string;
  /** 每次停留多少秒 */
  holdSec: number;
  /** 点通知是否打开弹窗（只有首页系统通知可以，全站通知一律不能点；用户 12-23 定）；弹窗里放文字、图片，或两样都放 */
  popup: boolean;
  titleEn: string;
  titleHi: string;
  bodyEn: string;
  bodyHi: string;
  /** 图片地址（https） */
  imageEn: string;
  imageHi: string;
  /** 弹窗里按钮跳转的地址（https，可空 = 没有按钮） */
  link: string;
}

/**
 * 通知（docs/contracts/notice.md），两处用同一种结构、各有开关，默认都关：
 * notice = 首页通知条里的系统通知，和人气动态共用一排；
 * siteNotice = 全站通知，所有页面和游戏顶部从右往左慢慢移动过去，holdSec 是移动一次用的时间。
 */
export interface NoticeSettings {
  enabled: boolean;
  /** 每隔多少秒出现一条。0 = 不留间隔 */
  intervalSec: number;
  items: NoticeItem[];
}

/** 任务大厅里「看视频」用的一个视频（先用短剧站已有的视频，地址由运营在后台填）。 */
export interface TaskVideo {
  id: string;
  /** 视频文件地址（https，mp4） */
  url: string;
  /** 封面图（https，可空） */
  poster: string;
  title: string;
  /** 点击跳转的地址（https，可空）：播放时点画面、看完后点按钮都打开它 */
  link: string;
  /** 视频时长（秒，后台填地址时自动识别）：达到 videoMinSec 算长视频，不到的算短视频 */
  sec: number;
  /** 每人每天最多看这条几次；0 或没有 = 不限（只受 videoPerDay 限制） */
  perUser?: number;
  /** 投放这条视频的商家（见 AdCreative.advertiser） */
  advertiser?: string;
  pixel?: PartnerPixel;
  enabled: boolean;
}

/** 任务大厅（docs/contracts/tasks.md）。每日登录的金额在 economy.dailyLogin。 */
export interface TaskSettings {
  /** 看一次长视频（时长 ≥ videoMinSec）的奖励 */
  videoReward: number;
  /** 长视频看满多少秒才能领 */
  videoMinSec: number;
  /** 看完一次短视频（时长 < videoMinSec，要看完整条）的奖励 */
  videoShortReward: number;
  /** 每人每天最多几次（长短合计）。0 = 关掉这个任务 */
  videoPerDay: number;
  /** 当天累计看满 count 次另给 reward，每档每天领一次 */
  videoGoals: { count: number; reward: number }[];
  /** 游客也能看视频领奖励（默认不能，推动注册） */
  videoGuests: boolean;
  videos: TaskVideo[];
  /** 邀请一个好友（对方注册并玩满 inviteMinPlays 局）的奖励。0 = 关掉 */
  inviteReward: number;
  /** 每人每天最多领几个邀请奖励（超出的留到第二天领） */
  invitePerDay: number;
  inviteMinPlays: number;
  /** 被邀请人账号建立多久之内才能绑定邀请人（防止老账号互刷） */
  inviteMaxAgeHours: number;
  /** 双方用过同一个 IP（默认关）/ 同一台设备（默认开）就不发 */
  inviteBlockSameIp: boolean;
  inviteBlockSameDevice: boolean;
}

/**
 * 按国家限制访问（见 access.ts）。默认开：只放行印度、巴基斯坦、孟加拉、美国、英国（用户 12-24 定）。
 * 运营后台不受这项限制，所以人在名单外也能进后台把自己的 IP 加进白名单。
 */
export interface AccessSettings {
  enabled: boolean;
  /** 放行的国家，两位字母代码（ISO 3166-1），例如 IN、PK、BD、US、GB */
  countries: string[];
  /** IP 白名单：完整地址，或 IPv4 网段（1.2.3.0/24）。IPv6 按 /64 比 */
  allowIps: string[];
}

/**
 * 看广告换道具（docs/contracts/item-ads.md，用户 2026-12-26 定：阳光只能跳关，其余道具免费的用完后看广告）。
 * 名单里的游戏：每局先送几个（数量在游戏里定），用完后每种道具可以花 Sun 买 sunPerRun 次，再要就看一条视频拿一个。
 * 视频用任务大厅那一批（tasks.videos 里启用的）。
 */
export interface ItemAdSettings {
  /** 总开关。关掉时所有游戏照旧花 Sun 买道具 */
  enabled: boolean;
  /** 开了这个玩法的游戏 */
  games: string[];
  /** 每局每种道具最多花 Sun 买几次；0 = 只能看广告。跳关不管这个，永远只能看广告 */
  sunPerRun: number;
  /** 每局最多看几次广告 */
  perRun: number;
  /** 每个账号每天最多看几次 */
  perDay: number;
  /** 一条广告最多要看多少秒；视频更短就看完整条 */
  maxSec: number;
  /** 视频都放不出来时，每局最多白送几个（0 = 不送） */
  fallbackFree: number;
}

/**
 * 过关面板上的「注册好礼」按钮（docs/contracts/promo.md）：只给游客看，每过 every 关在「下一关」下方出现一次。
 * link 空着 = 点了注册 SunQQ 账号；填了 = 点了打开这个网址（用户 12-29 定）。
 * 第二行里的 {sun} 换成 bonus.register（真正会发的数）；跳外部网址时我们发不了 Sun，带 {sun} 的那行不显示。
 */
export const SIGNUP_BADGE_LOOKS = ['gift', 'neon', 'ticket', 'rotate'] as const;
export interface SignupBadgeSettings {
  enabled: boolean;
  /** 每过几关出现一次 */
  every: number;
  /** 样式：红色礼盒 / 霓虹跑灯 / 礼券；rotate = 三种轮着出 */
  look: (typeof SIGNUP_BADGE_LOOKS)[number];
  /** 点击打开的网址（https），空 = 注册 SunQQ 账号 */
  link: string;
  /** 下面三项只在填了 link（商家广告）时有用 */
  advertiser: string;
  /** 注册用户也看得到（注册 SunQQ 的按钮永远只给游客看） */
  showToRegistered: boolean;
  pixel?: PartnerPixel;
  /** 按钮上的字，三种语言各一句 */
  textHl: string;
  textEn: string;
  textHi: string;
  /** 第二行小字，可以空着（不显示） */
  subHl: string;
  subEn: string;
  subHi: string;
}

/**
 * 游戏页里会自己弹出来的窗口，每处一个开关（用户 12-29 定：先全关，需要再开）。
 * 弹窗广告的开关在 ads.enabled。玩家自己点开的、花 Sun 时才出现的提示不归这里管。
 */
export interface PopupSettings {
  /** 第一次打开某款游戏时自动弹玩法说明 */
  howto: boolean;
  /** 游客过了第 2 关（外部游戏：玩满 5 分钟）自动弹整屏注册提示 */
  guestGate: boolean;
}

export const DEFAULTS = {
  access: {
    enabled: true,
    countries: ['IN', 'PK', 'BD', 'US', 'GB'],
    allowIps: [],
  } as AccessSettings,
  bonus: {
    guestStart: 10_000,
    register: 50_000,
    perIpPerDay: 3,
    pwSignupPerDevice: 2,
    pwSignupPerIp: 0,
  } as BonusSettings,
  economy: {
    playFee: 5_000,
    freeRounds: 3,
    refundSec: 15,
    minPlaySec: 15,
    bucketCap: 30_000,
    bucketPerMin: 100,
    dailyLogin: 10_000,
    xpPer1000: 10,
    xpFinish: 50,
    xpRecord: 50,
    xpFirstDaily: 200,
    feeExempt: ['hilo', 'rally', 'mines', 'drop'],
    partyFee: false,
    partyXp: false,
  } as EconomySettings,
  tasks: {
    videoReward: 20_000,
    videoMinSec: 30,
    videoShortReward: 10_000,
    videoPerDay: 30,
    videoGoals: [
      { count: 5, reward: 50_000 },
      { count: 10, reward: 100_000 },
    ],
    videoGuests: false,
    videos: [],
    inviteReward: 50_000,
    invitePerDay: 5,
    inviteMinPlays: 3,
    inviteMaxAgeHours: 72,
    // 用户 2026-12-22 定：默认只查同设备。印度手机网络很多人共用 IP，会误伤真实好友
    inviteBlockSameIp: false,
    inviteBlockSameDevice: true,
  } as TaskSettings,
  // 用户 2026-12-28 定：所有自研闯关 / 对战游戏默认开（竞猜游戏没有道具）
  itemAds: {
    enabled: true,
    games: [
      'match3',
      'diya',
      'blocks',
      'rang',
      'jod',
      'shaadi',
      'kancha',
      'bazaar',
      'bhoot',
      'jet',
      'sadak',
      'carrom',
      'goti',
      'qila',
      'bagh',
      'chakka',
    ],
    sunPerRun: 1,
    perRun: 3,
    perDay: 30,
    maxSec: 30,
    fallbackFree: 1,
  } as ItemAdSettings,
  ads: {
    enabled: false,
    onEnterGame: true,
    onGameOver: false,
    showToRegistered: false,
    minIntervalSec: 180,
    maxPerDay: 6,
    closeAfterSec: 5,
    source: 'images',
    creatives: [],
    code: '',
  } as AdSettings,
  signupBadge: {
    enabled: false,
    every: 2,
    look: 'gift',
    textHl: 'Sign up karo, gift pao!',
    textEn: 'Sign up & get a gift!',
    textHi: 'साइन अप करें, गिफ्ट पाएं!',
    link: '',
    advertiser: '',
    showToRegistered: true,
    // 默认不写送多少 Sun（用户 12-30 定：写金额怕被广告平台判违规）
    subHl: '',
    subEn: '',
    subHi: '',
  } as SignupBadgeSettings,
  popups: { howto: false, guestGate: false } as PopupSettings,
  hype: {
    enabled: false,
    onlineMin: 800,
    onlineMax: 3_000,
    perGame: true,
    ticker: true,
    records: false,
    recordBots: 8,
    recordTopLevel: 120,
  } as HypeSettings,
  notice: { enabled: false, intervalSec: 60, items: [] } as NoticeSettings,
  siteNotice: { enabled: false, intervalSec: 300, items: [] } as NoticeSettings,
  tracking: {
    enabled: false,
    metaPixelId: '',
    ga4Id: '',
    googleAdsId: '',
    googleAdsSignupLabel: '',
    googleAdsRedeemLabel: '',
    googleAdsEngagedLabel: '',
    tiktokPixelId: '',
    serverSide: true,
    metaTestCode: '',
    tiktokTestCode: '',
  } as TrackingSettings,
  records: {
    games: DEFAULT_RECORD_GAMES,
    topN: 10,
    spendStopAt: 0,
  } as RecordsSettings,
  banner: {
    enabled: true,
    showToRegistered: true,
    rotateSec: 5,
    creatives: [],
    side: [],
  } as BannerSettings,
  festival: {
    enabled: false,
    eventId: 'egg-1',
    titleEn: 'Golden Egg',
    titleHi: 'सुनहरा अंडा',
    startAt: 0,
    endAt: 0,
    playsPerHammer: 2,
    firstPlayHammer: true,
    // 12-27 用户定：玩 2 局 1 把每天 5 把、看 1 条视频 1 把每天 3 把、转发给 2 把
    videosPerHammer: 1,
    playHammersPerDay: 5,
    videoHammersPerDay: 3,
    shareHammers: 2,
    freeHammers: 0,
    hammersPerDay: 10,
    // 12-26 用户定：游客不注册也能砸（留住投流进来的人），大奖发放时人工审核
    registeredOnly: false,
    oneDevice: true,
    dailyBudget: 20_000_000,
    prizesPerDay: 1,
    ipPrizes: 2,
    ipPrizeDays: 2,
    testIds: [],
    showcase: [],
    prizes: [
      {
        id: 'p1',
        nameEn: '5,000 Sun',
        nameHi: '5,000 Sun',
        kind: 'sun',
        amount: 5_000,
        pct: 50,
        stock: 0,
        big: false,
      },
      {
        id: 'p2',
        nameEn: '10,000 Sun',
        nameHi: '10,000 Sun',
        kind: 'sun',
        amount: 10_000,
        pct: 30,
        stock: 0,
        big: false,
      },
      {
        id: 'p3',
        nameEn: '20,000 Sun',
        nameHi: '20,000 Sun',
        kind: 'sun',
        amount: 20_000,
        pct: 14,
        stock: 0,
        big: false,
      },
      {
        id: 'p4',
        nameEn: '50,000 Sun',
        nameHi: '50,000 Sun',
        kind: 'sun',
        amount: 50_000,
        pct: 5,
        stock: 0,
        big: false,
      },
      {
        id: 'p5',
        nameEn: '5,00,000 Sun',
        nameHi: '5,00,000 Sun',
        kind: 'sun',
        amount: 500_000,
        pct: 1,
        stock: 0,
        big: true,
      },
    ],
  } as FestivalSettings,
};
export type SettingKey = keyof typeof DEFAULTS;
export const SETTING_KEYS = Object.keys(DEFAULTS) as SettingKey[];

export async function getSetting<K extends SettingKey>(
  db: D1Database,
  key: K,
): Promise<(typeof DEFAULTS)[K]> {
  const row = await db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .bind(key)
    .first<{ value: string }>();
  let stored: Record<string, unknown> = {};
  try {
    stored = row ? (JSON.parse(row.value) as Record<string, unknown>) : {};
  } catch {
    /* 坏数据按默认 */
  }
  return { ...DEFAULTS[key], ...stored } as (typeof DEFAULTS)[K];
}

const intIn = (v: unknown, name: string, min: number, max: number) => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max)
    throw bad(`${name} must be an integer between ${min} and ${max}`);
  return v;
};
const boolOf = (v: unknown, name: string) => {
  if (typeof v !== 'boolean') throw bad(`${name} must be true or false`);
  return v;
};
/** 商家名：去掉首尾空格，最多 40 字，只留字母数字、空格和 _ - . & 以及中文等文字（报数链接里要用） */
export const advertiserOf = (v: unknown, name: string) => {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v !== 'string') throw bad(`${name} is invalid`);
  const t = v.trim().replace(/\s+/g, ' ');
  if (t.length > 40 || !/^[\p{L}\p{N} _.&-]*$/u.test(t))
    throw bad(`${name}: up to 40 letters, digits, spaces or _ . & -`);
  return t;
};
const httpsUrl = (v: unknown, name: string, optional = false) => {
  if (optional && (v === '' || v === undefined || v === null)) return '';
  if (typeof v !== 'string' || v.length > 1000) throw bad(`${name} is invalid`);
  try {
    if (new URL(v).protocol === 'https:') return v;
  } catch {
    /* fallthrough */
  }
  throw bad(`${name} must be an https URL`);
};

/** 商家像素：没填的都是空字符串 */
function pixelOf(v: unknown, at: string): PartnerPixel {
  const x = (v ?? {}) as Record<string, unknown>;
  const str = (k: string, max: number) => {
    const s = x[k] ?? '';
    if (typeof s !== 'string' || s.trim().length > max)
      throw bad(`${at}.${k} must be text up to ${max} characters`);
    return s.trim();
  };
  const meta = str('meta', 20);
  if (meta && !/^\d{6,20}$/.test(meta))
    throw bad(`${at}.meta must be a Meta pixel ID (digits only)`);
  const event = (k: string) => {
    const s = str(k, 50);
    if (s && !/^[A-Za-z][A-Za-z0-9_]*$/.test(s))
      throw bad(`${at}.${k} must be an event name (letters, digits, _)`);
    return s;
  };
  const params = str('params', 300);
  for (const p of params ? params.split('&') : [])
    if (!/^[A-Za-z0-9_]{1,40}=[^=]*$/.test(p))
      throw bad(`${at}.params must look like key=value&key2=value2`);
  return {
    meta,
    viewEvent: event('viewEvent'),
    clickEvent: event('clickEvent'),
    params,
    viewUrl: httpsUrl(x.viewUrl, `${at}.viewUrl`, true),
    clickUrl: httpsUrl(x.clickUrl, `${at}.clickUrl`, true),
  };
}

function parseCreatives(list: unknown): AdCreative[] {
  if (!Array.isArray(list) || list.length > 50) throw bad('creatives must be a list (max 50)');
  return list.map((c, i) => {
    const x = (c ?? {}) as Record<string, unknown>;
    return {
      id: typeof x.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(x.id) ? x.id : `ad${i + 1}`,
      image: httpsUrl(x.image, `creatives[${i}].image`),
      link: httpsUrl(x.link, `creatives[${i}].link`, true),
      weight: intIn(x.weight ?? 1, `creatives[${i}].weight`, 1, 100),
      enabled: x.enabled === undefined ? true : boolOf(x.enabled, `creatives[${i}].enabled`),
      advertiser: advertiserOf(x.advertiser, `creatives[${i}].advertiser`),
      pixel: pixelOf(x.pixel, `creatives[${i}].pixel`),
    };
  });
}

function parseGoals(list: unknown, perDay: number): TaskSettings['videoGoals'] {
  if (!Array.isArray(list) || list.length > 10) throw bad('videoGoals must be a list (max 10)');
  const goals = list.map((g, i) => {
    const x = (g ?? {}) as Record<string, unknown>;
    return {
      // 档位不能超过每天次数，否则永远达不到
      count: intIn(x.count, `videoGoals[${i}].count`, 1, Math.max(1, perDay)),
      reward: intIn(x.reward, `videoGoals[${i}].reward`, 1, 10_000_000),
    };
  });
  if (new Set(goals.map((g) => g.count)).size !== goals.length)
    throw bad('videoGoals must have different counts');
  return goals.sort((a, b) => a.count - b.count);
}

function parseVideos(list: unknown): TaskVideo[] {
  if (!Array.isArray(list) || list.length > 50) throw bad('videos must be a list (max 50)');
  const seen = new Set<string>();
  return list.map((c, i) => {
    const x = (c ?? {}) as Record<string, unknown>;
    let id = typeof x.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(x.id) ? x.id : `v${i + 1}`;
    while (seen.has(id)) id = `${id}-${i + 1}`;
    seen.add(id);
    const title = typeof x.title === 'string' ? x.title.trim().slice(0, 80) : '';
    return {
      id,
      url: httpsUrl(x.url, `videos[${i}].url`),
      poster: httpsUrl(x.poster, `videos[${i}].poster`, true),
      title,
      link: httpsUrl(x.link, `videos[${i}].link`, true),
      sec: intIn(x.sec ?? 30, `videos[${i}].sec`, 5, 7200),
      perUser: intIn(x.perUser ?? 0, `videos[${i}].perUser`, 0, 500),
      enabled: x.enabled === undefined ? true : boolOf(x.enabled, `videos[${i}].enabled`),
      advertiser: advertiserOf(x.advertiser, `videos[${i}].advertiser`),
      pixel: pixelOf(x.pixel, `videos[${i}].pixel`),
    };
  });
}

/** 未砸中展示奖品：只管展示，最多 20 条。礼品要有名字，阳光要有数量。 */
function parseShowcase(list: unknown): FestivalShow[] {
  if (!Array.isArray(list) || list.length > 20) throw bad('showcase must be a list of up to 20');
  return list.map((c, i) => {
    const x = (c ?? {}) as Record<string, unknown>;
    const at = `showcase[${i}]`;
    const text = (name: string) => {
      const v = x[name] ?? '';
      if (typeof v !== 'string' || v.trim().length > 40)
        throw bad(`${at}.${name} must be text up to 40 characters`);
      return v.trim();
    };
    const kind = x.kind === undefined ? 'gift' : x.kind;
    if (kind !== 'sun' && kind !== 'gift') throw bad(`${at}.kind must be sun or gift`);
    const nameEn = text('nameEn');
    if (kind === 'gift' && !nameEn) throw bad(`${at}.nameEn: a gift needs a name`);
    return {
      kind,
      nameEn,
      nameHi: text('nameHi'),
      amount: kind === 'sun' ? intIn(x.amount, `${at}.amount`, 1, 100_000_000) : 0,
    };
  });
}

/** 奖池：概率加起来必须正好 100%，而且至少要有一个不限量的奖（库存或预算用完时拿它保底）。 */
function parsePrizes(list: unknown): FestivalPrize[] {
  if (!Array.isArray(list) || list.length < 1 || list.length > 12)
    throw bad('prizes must be a list of 1 to 12');
  const seen = new Set<string>();
  const prizes = list.map((c, i) => {
    const x = (c ?? {}) as Record<string, unknown>;
    const at = `prizes[${i}]`;
    const text = (name: string) => {
      const v = x[name] ?? '';
      if (typeof v !== 'string' || v.trim().length > 40)
        throw bad(`${at}.${name} must be text up to 40 characters`);
      return v.trim();
    };
    const id = typeof x.id === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(x.id) ? x.id : '';
    if (!id || seen.has(id)) throw bad(`${at}.id must be unique (letters, digits, - or _)`);
    seen.add(id);
    const kind = x.kind === undefined ? 'sun' : x.kind;
    if (kind !== 'sun' && kind !== 'item' && kind !== 'digital')
      throw bad(`${at}.kind must be sun, item or digital`);
    const stock = intIn(x.stock ?? 0, `${at}.stock`, 0, 100_000_000);
    // 实物、线上奖品必须限量：不限量等于可以无限中
    if (kind !== 'sun' && stock < 1)
      throw bad(`${at}.stock: a physical prize needs a stock of 1 or more`);
    const nameEn = text('nameEn');
    if (kind !== 'sun' && !nameEn) throw bad(`${at}.nameEn: a physical prize needs a name`);
    const pct = x.pct;
    // 0.07 * 100 在浮点里不是整 7，所以留一点误差
    if (
      typeof pct !== 'number' ||
      !(pct >= 0 && pct <= 100) ||
      Math.abs(Math.round(pct * 100) - pct * 100) > 1e-6
    )
      throw bad(`${at}.pct must be 0 to 100 with at most 2 decimals`);
    return {
      id,
      nameEn,
      nameHi: text('nameHi'),
      kind: kind as 'sun' | 'item' | 'digital',
      amount: kind !== 'sun' ? 0 : intIn(x.amount, `${at}.amount`, 1, 100_000_000),
      pct: Math.round(pct * 100) / 100,
      stock,
      big: boolOf(x.big ?? false, `${at}.big`),
      claimUrl: claimUrlOf(x.claimUrl, `${at}.claimUrl`),
      bitrefillProduct:
        kind === 'digital' ? bitrefillOf(x.bitrefillProduct, `${at}.bitrefillProduct`) : '',
      bitrefillPackage:
        kind === 'digital' ? bitrefillOf(x.bitrefillPackage, `${at}.bitrefillPackage`) : '',
    };
  });
  const total = prizes.reduce((n, p) => n + Math.round(p.pct * 100), 0);
  if (total !== 10_000)
    throw bad(`prizes: the chances add up to ${total / 100}%, they must add up to 100%`);
  if (!prizes.some((p) => p.stock === 0 && p.kind === 'sun'))
    throw bad('prizes: at least one Sun prize must have unlimited stock (0)');
  return prizes;
}

function parseNotices(list: unknown, canPopup: boolean): NoticeItem[] {
  if (!Array.isArray(list) || list.length > 20) throw bad('items must be a list (max 20)');
  const seen = new Set<string>();
  return list.map((c, i) => {
    const x = (c ?? {}) as Record<string, unknown>;
    const at = `items[${i}]`;
    const text = (name: string, max: number) => {
      const v = x[name] ?? '';
      if (typeof v !== 'string' || v.trim().length > max)
        throw bad(`${at}.${name} must be text up to ${max} characters`);
      return v.trim();
    };
    let id = typeof x.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(x.id) ? x.id : `n${i + 1}`;
    while (seen.has(id)) id = `${id}-${i + 1}`;
    seen.add(id);
    const item: NoticeItem = {
      id,
      enabled: boolOf(x.enabled ?? true, `${at}.enabled`),
      cutIn: boolOf(x.cutIn ?? false, `${at}.cutIn`),
      textEn: text('textEn', 200),
      textHi: text('textHi', 200),
      holdSec: intIn(x.holdSec ?? 10, `${at}.holdSec`, 3, 600),
      popup: boolOf(x.popup ?? false, `${at}.popup`) && canPopup,
      titleEn: text('titleEn', 100),
      titleHi: text('titleHi', 100),
      bodyEn: text('bodyEn', 2000),
      bodyHi: text('bodyHi', 2000),
      imageEn: httpsUrl(x.imageEn, `${at}.imageEn`, true),
      imageHi: httpsUrl(x.imageHi, `${at}.imageHi`, true),
      link: httpsUrl(x.link, `${at}.link`, true),
    };
    // 没启用的可以先存半成品
    if (item.enabled && !item.textEn && !item.textHi) throw bad(`${at} needs a text`);
    if (
      item.enabled &&
      item.popup &&
      !item.bodyEn &&
      !item.bodyHi &&
      !item.imageEn &&
      !item.imageHi
    )
      throw bad(`${at} popup needs a body or an image`);
    return item;
  });
}

/** 校验后台提交的设置，返回要存的完整对象。 */
export function parseSetting(key: SettingKey, v: unknown): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw bad('value must be an object');
  const o = { ...DEFAULTS[key], ...(v as Record<string, unknown>) } as Record<string, unknown>;
  if (key === 'access') {
    const countries = o.countries;
    const ips = o.allowIps;
    if (!Array.isArray(countries) || countries.length > 250) throw bad('countries is invalid');
    if (!Array.isArray(ips) || ips.length > 200) throw bad('allowIps is invalid');
    const cc = [
      ...new Set(
        countries.map((c) => {
          if (typeof c !== 'string' || !/^[A-Za-z]{2}$/.test(c.trim()))
            throw bad('countries must be 2-letter country codes, e.g. IN');
          return c.trim().toUpperCase();
        }),
      ),
    ];
    const enabled = boolOf(o.enabled, 'enabled');
    // 开着但一个国家都不放行 = 所有玩家都进不来，多半是手误
    if (enabled && cc.length === 0) throw bad('countries must not be empty when enabled');
    return {
      enabled,
      countries: cc,
      allowIps: [
        ...new Set(
          ips.map((ip) => {
            const t = typeof ip === 'string' ? ip.trim().toLowerCase() : '';
            if (!/^(\d{1,3}(\.\d{1,3}){3}(\/\d{1,2})?|[0-9a-f:]{2,39}(\/\d{1,3})?)$/.test(t))
              throw bad(`allowIps: "${String(ip).slice(0, 60)}" is not an IP address`);
            return t;
          }),
        ),
      ],
    };
  }
  if (key === 'bonus') {
    return {
      guestStart: intIn(o.guestStart, 'guestStart', 0, 10_000_000),
      register: intIn(o.register, 'register', 0, 10_000_000),
      perIpPerDay: intIn(o.perIpPerDay, 'perIpPerDay', 0, 10_000),
      pwSignupPerIp: intIn(o.pwSignupPerIp, 'pwSignupPerIp', 0, 10_000),
      pwSignupPerDevice: intIn(o.pwSignupPerDevice, 'pwSignupPerDevice', 0, 10_000),
    };
  }
  if (key === 'economy') {
    const list = o.feeExempt;
    if (
      !Array.isArray(list) ||
      list.length > 100 ||
      list.some((g) => typeof g !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(g))
    )
      throw bad('feeExempt must be a list of game ids');
    return {
      playFee: intIn(o.playFee, 'playFee', 0, 10_000_000),
      freeRounds: intIn(o.freeRounds, 'freeRounds', 0, 1000),
      refundSec: intIn(o.refundSec, 'refundSec', 0, 600),
      minPlaySec: intIn(o.minPlaySec, 'minPlaySec', 0, 3600),
      bucketCap: intIn(o.bucketCap, 'bucketCap', 0, 100_000_000),
      bucketPerMin: intIn(o.bucketPerMin, 'bucketPerMin', 0, 1_000_000),
      dailyLogin: intIn(o.dailyLogin, 'dailyLogin', 0, 10_000_000),
      xpPer1000: intIn(o.xpPer1000, 'xpPer1000', 0, 10_000),
      xpFinish: intIn(o.xpFinish, 'xpFinish', 0, 100_000),
      xpRecord: intIn(o.xpRecord, 'xpRecord', 0, 100_000),
      xpFirstDaily: intIn(o.xpFirstDaily, 'xpFirstDaily', 0, 100_000),
      feeExempt: [...new Set(list as string[])],
      partyFee: boolOf(o.partyFee, 'partyFee'),
      partyXp: boolOf(o.partyXp, 'partyXp'),
    };
  }
  if (key === 'itemAds') {
    const games = o.games;
    if (
      !Array.isArray(games) ||
      games.length > 100 ||
      games.some((g) => typeof g !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(g))
    )
      throw bad('games must be a list of game ids');
    return {
      enabled: boolOf(o.enabled, 'enabled'),
      games: [...new Set(games as string[])],
      sunPerRun: intIn(o.sunPerRun, 'sunPerRun', 0, 20),
      perRun: intIn(o.perRun, 'perRun', 1, 20),
      perDay: intIn(o.perDay, 'perDay', 1, 1000),
      maxSec: intIn(o.maxSec, 'maxSec', 5, 120),
      fallbackFree: intIn(o.fallbackFree, 'fallbackFree', 0, 5),
    };
  }
  if (key === 'tasks') {
    return {
      videoReward: intIn(o.videoReward, 'videoReward', 0, 10_000_000),
      videoMinSec: intIn(o.videoMinSec, 'videoMinSec', 5, 600),
      videoShortReward: intIn(o.videoShortReward, 'videoShortReward', 0, 10_000_000),
      videoPerDay: intIn(o.videoPerDay, 'videoPerDay', 0, 500),
      videoGoals: parseGoals(o.videoGoals, Number(o.videoPerDay)),
      videoGuests: boolOf(o.videoGuests, 'videoGuests'),
      videos: parseVideos(o.videos),
      inviteReward: intIn(o.inviteReward, 'inviteReward', 0, 10_000_000),
      invitePerDay: intIn(o.invitePerDay, 'invitePerDay', 0, 1000),
      inviteMinPlays: intIn(o.inviteMinPlays, 'inviteMinPlays', 0, 100),
      inviteMaxAgeHours: intIn(o.inviteMaxAgeHours, 'inviteMaxAgeHours', 1, 24 * 90),
      inviteBlockSameIp: boolOf(o.inviteBlockSameIp, 'inviteBlockSameIp'),
      inviteBlockSameDevice: boolOf(o.inviteBlockSameDevice, 'inviteBlockSameDevice'),
    };
  }
  if (key === 'festival') {
    const text = (name: string, max: number) => {
      const v = o[name] ?? '';
      if (typeof v !== 'string' || v.trim().length > max)
        throw bad(`${name} must be text up to ${max} characters`);
      return v.trim();
    };
    if (typeof o.eventId !== 'string' || !/^[A-Za-z0-9_-]{1,24}$/.test(o.eventId))
      throw bad('eventId must be 1-24 letters, digits, - or _');
    const startAt = intIn(o.startAt, 'startAt', 0, 4_102_444_800_000);
    const endAt = intIn(o.endAt, 'endAt', 0, 4_102_444_800_000);
    if (startAt && endAt && endAt <= startAt) throw bad('endAt must be after startAt');
    const ids = o.testIds;
    if (!Array.isArray(ids) || ids.length > 20 || ids.some((x) => !/^\d{6,12}$/.test(String(x))))
      throw bad('testIds must be a list of player ids (max 20)');
    return {
      enabled: boolOf(o.enabled, 'enabled'),
      eventId: o.eventId,
      titleEn: text('titleEn', 40),
      titleHi: text('titleHi', 40),
      startAt,
      endAt,
      playsPerHammer: intIn(o.playsPerHammer, 'playsPerHammer', 1, 100),
      firstPlayHammer: boolOf(o.firstPlayHammer ?? true, 'firstPlayHammer'),
      videosPerHammer: intIn(o.videosPerHammer, 'videosPerHammer', 0, 500),
      playHammersPerDay: intIn(o.playHammersPerDay ?? 5, 'playHammersPerDay', 0, 100),
      videoHammersPerDay: intIn(o.videoHammersPerDay ?? 3, 'videoHammersPerDay', 0, 100),
      shareHammers: intIn(o.shareHammers ?? 2, 'shareHammers', 0, 20),
      freeHammers: intIn(o.freeHammers, 'freeHammers', 0, 100),
      hammersPerDay: intIn(o.hammersPerDay, 'hammersPerDay', 1, 100),
      registeredOnly: boolOf(o.registeredOnly, 'registeredOnly'),
      oneDevice: boolOf(o.oneDevice, 'oneDevice'),
      dailyBudget: intIn(o.dailyBudget, 'dailyBudget', 0, 100_000_000_000),
      prizesPerDay: intIn(o.prizesPerDay ?? 1, 'prizesPerDay', 0, 100),
      ipPrizes: intIn(o.ipPrizes ?? 2, 'ipPrizes', 0, 1000),
      ipPrizeDays: intIn(o.ipPrizeDays ?? 2, 'ipPrizeDays', 1, 60),
      testIds: [...new Set(ids.map(String))],
      prizes: parsePrizes(o.prizes),
      showcase: parseShowcase(o.showcase ?? []),
    };
  }
  if (key === 'popups') {
    return {
      howto: boolOf(o.howto, 'howto'),
      guestGate: boolOf(o.guestGate, 'guestGate'),
    };
  }
  if (key === 'signupBadge') {
    const text = (name: 'textHl' | 'textEn' | 'textHi') => {
      const v = o[name];
      if (typeof v !== 'string' || [...v.trim()].length > 32)
        throw bad(`${name} must be text up to 32 characters`);
      return v.trim() || DEFAULTS.signupBadge[name]; // 清空 = 用默认的
    };
    const sub = (name: 'subHl' | 'subEn' | 'subHi') => {
      const v = o[name];
      if (typeof v !== 'string' || [...v.trim()].length > 32)
        throw bad(`${name} must be text up to 32 characters`);
      return v.trim(); // 清空 = 不显示这一行
    };
    const look = SIGNUP_BADGE_LOOKS.find((x) => x === o.look);
    if (!look) throw bad(`look must be one of ${SIGNUP_BADGE_LOOKS.join(', ')}`);
    return {
      enabled: boolOf(o.enabled, 'enabled'),
      every: intIn(o.every, 'every', 1, 50),
      look,
      textHl: text('textHl'),
      textEn: text('textEn'),
      textHi: text('textHi'),
      link: httpsUrl(o.link, 'link', true),
      advertiser: advertiserOf(o.advertiser, 'advertiser'),
      showToRegistered: boolOf(o.showToRegistered, 'showToRegistered'),
      pixel: pixelOf(o.pixel, 'pixel'),
      subHl: sub('subHl'),
      subEn: sub('subEn'),
      subHi: sub('subHi'),
    };
  }
  if (key === 'hype') {
    const onlineMin = intIn(o.onlineMin, 'onlineMin', 0, 10_000_000);
    const onlineMax = intIn(o.onlineMax, 'onlineMax', 0, 10_000_000);
    if (onlineMax < onlineMin) throw bad('onlineMax must be ≥ onlineMin');
    return {
      enabled: boolOf(o.enabled, 'enabled'),
      onlineMin,
      onlineMax,
      perGame: boolOf(o.perGame, 'perGame'),
      ticker: boolOf(o.ticker, 'ticker'),
      records: boolOf(o.records, 'records'),
      recordBots: intIn(o.recordBots, 'recordBots', 1, 10),
      recordTopLevel: intIn(o.recordTopLevel, 'recordTopLevel', 5, 999),
    };
  }
  if (key === 'notice' || key === 'siteNotice') {
    return {
      enabled: boolOf(o.enabled, 'enabled'),
      intervalSec: intIn(o.intervalSec, 'intervalSec', 0, 86_400),
      items: parseNotices(o.items, key === 'notice'),
    };
  }
  if (key === 'tracking') {
    const id = (name: string, re: RegExp, hint: string) => {
      const x = typeof o[name] === 'string' ? (o[name] as string).trim() : o[name];
      if (x === '' || x === undefined || x === null) return '';
      if (typeof x !== 'string' || !re.test(x)) throw bad(`${name} looks wrong (${hint})`);
      return x;
    };
    return {
      enabled: boolOf(o.enabled, 'enabled'),
      metaPixelId: id('metaPixelId', /^\d{6,20}$/, 'digits only'),
      ga4Id: id('ga4Id', /^G-[A-Z0-9]{4,16}$/, 'like G-ABC123XYZ'),
      googleAdsId: id('googleAdsId', /^AW-\d{6,15}$/, 'like AW-123456789'),
      googleAdsSignupLabel: id('googleAdsSignupLabel', /^[A-Za-z0-9_-]{4,40}$/, 'conversion label'),
      googleAdsRedeemLabel: id('googleAdsRedeemLabel', /^[A-Za-z0-9_-]{4,40}$/, 'conversion label'),
      googleAdsEngagedLabel: id(
        'googleAdsEngagedLabel',
        /^[A-Za-z0-9_-]{4,40}$/,
        'conversion label',
      ),
      tiktokPixelId: id(
        'tiktokPixelId',
        /^[A-Z0-9]{10,30}$/,
        'pixel code, capital letters and digits',
      ),
      serverSide: boolOf(o.serverSide, 'serverSide'),
      metaTestCode: id('metaTestCode', /^[A-Za-z0-9]{3,30}$/, 'like TEST12345'),
      tiktokTestCode: id('tiktokTestCode', /^[A-Za-z0-9]{3,30}$/, 'like TEST12345'),
    };
  }
  if (key === 'records') {
    const list = o.games;
    if (!Array.isArray(list) || list.length < 1 || list.length > 40)
      throw bad('games must be a list of 1–40 games');
    const seen = new Set<string>();
    const games = list.map((g, i) => {
      const x = (g ?? {}) as Record<string, unknown>;
      if (typeof x.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(x.id))
        throw bad(`games[${i}].id is not a game id`);
      if (x.by !== 'level' && x.by !== 'score' && x.by !== 'time')
        throw bad(`games[${i}].by must be level, score or time`);
      if (x.by === 'time' && !TIME_GAMES.includes(x.id))
        throw bad(`${x.id} does not report a finish time`);
      if (seen.has(x.id)) throw bad(`${x.id} is listed twice`);
      seen.add(x.id);
      return { id: x.id, by: x.by };
    });
    return {
      games,
      topN: intIn(o.topN, 'topN', 3, 50),
      spendStopAt: intIn(o.spendStopAt, 'spendStopAt', 0, 4_102_444_800_000),
    };
  }
  const creatives = parseCreatives(o.creatives);
  if (key === 'banner') {
    return {
      enabled: boolOf(o.enabled, 'enabled'),
      showToRegistered: boolOf(o.showToRegistered, 'showToRegistered'),
      rotateSec: intIn(o.rotateSec, 'rotateSec', 2, 120),
      creatives,
      side: parseCreatives(o.side),
    };
  }
  if (o.source !== 'images' && o.source !== 'code') throw bad('source must be images or code');
  if (typeof o.code !== 'string' || o.code.length > 20_000) throw bad('code is too long');
  return {
    enabled: boolOf(o.enabled, 'enabled'),
    onEnterGame: boolOf(o.onEnterGame, 'onEnterGame'),
    onGameOver: boolOf(o.onGameOver, 'onGameOver'),
    showToRegistered: boolOf(o.showToRegistered, 'showToRegistered'),
    minIntervalSec: intIn(o.minIntervalSec, 'minIntervalSec', 0, 86_400),
    maxPerDay: intIn(o.maxPerDay, 'maxPerDay', 0, 1000),
    closeAfterSec: intIn(o.closeAfterSec, 'closeAfterSec', 0, 60),
    source: o.source,
    code: o.code,
    creatives,
  };
}

export async function putSetting(db: D1Database, key: SettingKey, value: unknown, now: number) {
  const v = parseSetting(key, value);
  await db
    .prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES (?1, ?2, ?3)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    )
    .bind(key, JSON.stringify(v), now)
    .run();
  return v;
}

/** 给大厅的广告配置：关掉时只回 enabled:false；只带启用的图片。 */
export async function publicAds(db: D1Database) {
  const a = await getSetting(db, 'ads');
  if (!a.enabled) return { enabled: false };
  return {
    ...a,
    creatives: a.source === 'images' ? a.creatives.filter((c) => c.enabled) : [],
    code: a.source === 'code' ? a.code : '',
  };
}

/**
 * 过关按钮当商家广告时的广告编号（统计和报数用）：换了商家或链接就是另一条广告，数据分开算。
 * 只要稳定、不重复就行，不是安全用途。
 */
export function badgeAdId(s: Pick<SignupBadgeSettings, 'link' | 'advertiser'>): string {
  let h = 0x811c9dc5;
  for (const ch of `${s.advertiser}\n${s.link}`)
    h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193) >>> 0;
  return `btn-${h.toString(36)}`;
}

/** 给大厅的注册好礼按钮：关掉时只回 enabled:false。 */
export async function publicSignupBadge(db: D1Database) {
  const s = await getSetting(db, 'signupBadge');
  return s.enabled ? { ...s, id: badgeAdId(s) } : { enabled: false };
}

/** 给大厅的人气展示配置：关掉时只回 enabled:false。 */
export async function publicHype(db: D1Database) {
  const h = await getSetting(db, 'hype');
  if (!h.enabled) return { enabled: false };
  return {
    enabled: true,
    onlineMin: h.onlineMin,
    onlineMax: h.onlineMax,
    perGame: h.perGame,
    ticker: h.ticker,
  };
}

/** 给大厅的系统通知或全站通知：关掉（或没有启用的通知）时只回 enabled:false；只带启用的，没开弹窗的不带弹窗内容。 */
export async function publicNotice(db: D1Database, key: 'notice' | 'siteNotice') {
  const n = await getSetting(db, key);
  const items = n.enabled ? n.items.filter((x) => x.enabled) : [];
  if (!items.length) return { enabled: false };
  return {
    enabled: true,
    intervalSec: n.intervalSec,
    items: items.map((x) => ({
      id: x.id,
      cutIn: x.cutIn,
      textEn: x.textEn,
      textHi: x.textHi,
      holdSec: x.holdSec,
      popup: x.popup
        ? {
            titleEn: x.titleEn,
            titleHi: x.titleHi,
            bodyEn: x.bodyEn,
            bodyHi: x.bodyHi,
            imageEn: x.imageEn,
            imageHi: x.imageHi,
            link: x.link,
          }
        : null,
    })),
  };
}

/** 给大厅的像素配置：关掉时只回 enabled:false，测试代码不下发。 */
export async function publicTracking(db: D1Database) {
  const t = await getSetting(db, 'tracking');
  if (!t.enabled) return { enabled: false as const };
  return {
    enabled: true as const,
    metaPixelId: t.metaPixelId,
    ga4Id: t.ga4Id,
    googleAdsId: t.googleAdsId,
    googleAdsSignupLabel: t.googleAdsSignupLabel,
    googleAdsRedeemLabel: t.googleAdsRedeemLabel,
    googleAdsEngagedLabel: t.googleAdsEngagedLabel,
    tiktokPixelId: t.tiktokPixelId,
  };
}

/** 给大厅的挂屏广告配置：关掉时只回 enabled:false；只带启用的图（空列表 = 大厅放自家游戏图）。 */
export async function publicBanner(db: D1Database) {
  const b = await getSetting(db, 'banner');
  if (!b.enabled) return { enabled: false };
  return {
    ...b,
    creatives: b.creatives.filter((c) => c.enabled),
    side: (b.side ?? []).filter((c) => c.enabled),
  };
}
