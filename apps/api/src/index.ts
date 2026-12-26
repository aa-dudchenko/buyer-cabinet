import { app } from './app';
import type { Env } from './env';
import { OrderRepository } from './repository';

export default {
  fetch: app.fetch,
  async scheduled(_controller, env) {
    const deleted = await new OrderRepository(env.DB).deleteExpired(new Date());
    console.log(JSON.stringify({ level: 'info', msg: 'expired sessions deleted', deleted }));
  },
} satisfies ExportedHandler<Env>;
