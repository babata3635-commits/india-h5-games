# Hinglish 文案约定（语言代码 `hl`）

12-28 用户定：站内语言是 Hinglish（默认）、English、हिन्दी 三种。Hinglish = 印地语用英文字母写，夹着印度人日常说的英文词，像 WhatsApp 聊天，不像课本。

## 写法

1. 只用英文字母（ASCII 为主），**不能出现天城文**。₹、☀、emoji、标点照原文。
2. 英文游戏词保留英文：Play, Level, Stage, Score, Moves, Coins, Sun, Key, Shield, Bomb, Hint, Revive, Video, Ad, Login, Sign up, Account, Password, Friend, Battle, Rank, Record, Free, Bonus, Reward, Settings, Wallet, Balance。
3. 句子骨架用印地语：动词、语气、连接词。例："Level paar karne ke liye 3 diye jalao"。
4. 称呼用 **tum**（命令式 -o：khelo, dekho, dabao, chuno, lo, karo）。不用 aap / kijiye，不用 tu。
5. 短。按钮和标题不能比英文长太多（最多约 1.2 倍；按钮尽量 ≤ 14 个字符），比英文长就直接保留英文词。
6. 原意照英文版，不加承诺，不加内容。钱、年龄、扣费、不能提现这类话必须准确，宁可多用英文。
7. `{n}`、`{name}` 这类占位符原样保留、一个不少；换行符 `\n` 和 HTML/标记照旧。键名不动。
8. 全大写的英文（PLAY, NITRO）仍然全大写。游戏名、角色名、道具名用英文版的写法。
9. 数字和单位照英文版。

## 统一拼写

| 意思        | 写法                             | 意思          | 写法          |
| ----------- | -------------------------------- | ------------- | ------------- |
| 玩 / 再玩   | Khelo / Phir se khelo            | 更多游戏      | Aur games     |
| 继续        | Jaari rakho                      | 开始          | Shuru karo    |
| 关闭        | Band karo                        | 取消          | Cancel        |
| 不用了      | Nahi, thanks                     | 好的          | Theek hai     |
| 看视频      | Video dekho                      | 领取          | Claim karo    |
| 今天 / 明天 | Aaj / Kal                        | 现在          | Abhi          |
| 剩余        | baaki                            | 用完          | khatam        |
| 不够        | kam hai                          | 需要          | chahiye       |
| 赢 / 输     | Jeet gaye / Haar gaye            | 通过一关      | Level paar    |
| 失败        | Stage fail                       | 下一关        | Agla level    |
| 主页        | Home                             | 重试          | Phir try karo |
| 点击        | tap karo                         | 拖动          | drag karo     |
| 滑动        | swipe karo                       | 选择          | chuno         |
| 朋友        | dost                             | 送            | bhejo         |
| 你的        | tumhara / tumhari / tumhare      | 不能 / 不     | nahi          |
| 和          | aur                              | 或            | ya            |
| 是 / 有     | hai / hain                       | 在里面        | mein          |
| 为了        | ke liye                          | 什么 / 为什么 | kya / kyun    |
| 每          | har                              | 快            | jaldi         |
| 只          | sirf                             | 全部          | sab           |
| 之前 / 之后 | pehle / baad                     | 时间          | time          |
| 等          | ruko                             | 登录          | Login karo    |
| 很棒        | Zabardast! / Kamaal! / Shabaash! | 完成          | ho gaya       |

固定拼写：nahi（不写 nahin/nhi）、mein、hai、hain、kya、kyun、karo、gaya、gayi、gaye、zyada、thoda、dobara 用 "phir se"、khatam、accha。

## 位置

- 大厅通用：`apps/lobby/lib/i18n.hl.ts`；组件里自带的文案在各自的 `TEXT.hl`。
- 游戏：`content/i18n/hl.json`、`games/{bazaar,bhoot,shaadi}/i18n/hl.json`，键和 `en.json` 一一对应。
- 玩法说明：`apps/lobby/data/howto.ts` 每步的 `hl`。
- 没有 Hinglish 的内容（条款和隐私、后台填的公告、奖品名、游戏页给搜索引擎的介绍）显示英文版。
- `/hi` 网址固定印地语；Hinglish 和英文共用 `/` 下的网址。
