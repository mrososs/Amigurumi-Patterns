import type { Bindings } from './env.ts';
import { createApp } from './app.ts';
import { runScheduled } from './services/scheduled.ts';

const app = createApp();

export default {
  fetch: app.fetch,
  /** Cron trigger (staging/production): publishes due scheduled patterns and sends due broadcasts. */
  scheduled(_controller: ScheduledController, env: Bindings, ctx: ExecutionContext): void {
    ctx.waitUntil(runScheduled(env));
  },
} satisfies ExportedHandler<Bindings>;
