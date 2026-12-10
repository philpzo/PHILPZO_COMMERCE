import { Global, Inject, Module, OnModuleDestroy } from '@nestjs/common';
import { createDatabasePool, createDrizzleClient, type PhilpzoDatabase } from '@philpzo/database';
import type { Pool } from 'pg';
import type { ApiEnv } from '../common/env';

export const API_ENV = Symbol('API_ENV');
export const PG_POOL = Symbol('PG_POOL');
export const DRIZZLE_DB = Symbol('DRIZZLE_DB');

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [API_ENV],
      useFactory: (env: ApiEnv) => createDatabasePool(env.DATABASE_URL),
    },
    {
      provide: DRIZZLE_DB,
      inject: [PG_POOL],
      useFactory: (pool: Pool): PhilpzoDatabase => createDrizzleClient(pool),
    },
  ],
  exports: [PG_POOL, DRIZZLE_DB],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
