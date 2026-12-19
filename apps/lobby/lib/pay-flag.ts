// 充值总开关（构建时变量）。默认关闭：Sun 只能通过 Game Key 和游戏内获得，在生态内消耗。
// 关闭时大厅不显示任何充值入口；sun-api 那边还有自己的开关 PAY_ENABLED，两边都要打开才能充值。
export const PAY_ENABLED = process.env.NEXT_PUBLIC_PAY_ENABLED === "true";
