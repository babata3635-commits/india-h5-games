import { createApp } from './app';
import type { Env } from './env';
import { expireBans } from './moderation';
import { cleanupOtp } from './otp';
import { cleanup } from './ratelimit';

const app = createApp();

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      Promise.all([
        cleanup(env.DB, Date.now()),
        cleanupOtp(env.DB, Date.now()),
        expireBans(env.DB, Date.now()),
      ]),
    );
  },
} satisfies ExportedHandler<Env>;
