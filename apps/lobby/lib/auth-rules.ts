// 用户名和密码规则，和 services/sun-api/src/password.ts 保持一致。
// 规则要尽量松：任何语言的文字（含印地语）、纯数字都可以。

/** 手机键盘常自动补空格：用户名里的空白一律去掉（提交时做，不在打字时做）。 */
export const cleanUsername = (raw: string) => raw.normalize("NFC").replace(/\s/g, "");

const PLAYER_ID = /^[1-9]\d{7}$/;
const USERNAME = /^(?:[^\s<>\p{C}]|[\u200c\u200d]){2,30}$/u;

export type UsernameProblem = "usernameRule" | "usernameLikeId";
export function usernameProblem(name: string): UsernameProblem | null {
  if (!USERNAME.test(name)) return "usernameRule";
  if (PLAYER_ID.test(name.replace(/-/g, ""))) return "usernameLikeId";
  return null;
}

/** 登录名：8 位玩家 ID（可带空格、横线）或用户名；都不像就返回空串。 */
export function cleanLogin(raw: string): string {
  const id = raw.replace(/[\s-]/g, "");
  if (PLAYER_ID.test(id)) return id;
  const name = cleanUsername(raw);
  return USERNAME.test(name) ? name : "";
}

export const passwordOk = (pw: string) => [...pw].length >= 6 && [...pw].length <= 64;
