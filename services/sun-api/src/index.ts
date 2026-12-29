import { createApp } from './app';
import type { Env } from './env';
import { settleDue } from './leaderboard';
import { expireBans } from './moderation';
import { cleanupOtp } from './otp';
import { cleanup } from './ratelimit';
import { cleanupTracking } from './tracking';
import { cleanupVisits } from './visits';
import { cleanupPromoStats } from './promo-stats';

import { partySocket } from './party/routes';
export { PartyRoom } from './party/room';

const app = createApp();

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    // 好友房间的 WebSocket 不经过 Hono（见 party/routes.ts）
    return (await partySocket(req, env)) ?? app.fetch(req, env, ctx);
  },
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      Promise.all([
        cleanup(env.DB, Date.now()),
        cleanupOtp(env.DB, Date.now()),
        expireBans(env.DB, Date.now()),
        cleanupTracking(env.DB, Date.now()),
        cleanupPromoStats(env.DB, Date.now()),
        cleanupVisits(env.DB, Date.now()),
        // 排行榜结算：印度时间 00:05 那次是正点结算，其他时间跑也安全（已结算的不会重复发）
        settleDue(env, Date.now()),
      ]),
    );
  },
} satisfies ExportedHandler<Env>;
