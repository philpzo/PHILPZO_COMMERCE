import { Inject, Injectable } from '@nestjs/common';
import type { CourierAdapter } from './courier-adapter.interface';
import { DelhiveryAdapter } from './adapters/delhivery.adapter';
import { BlueDartAdapter } from './adapters/bluedart.adapter';
import { EkartAdapter } from './adapters/ekart.adapter';
import { XpressBeesAdapter } from './adapters/xpressbees.adapter';
import { ShadowfaxAdapter } from './adapters/shadowfax.adapter';
import { DtdcAdapter } from './adapters/dtdc.adapter';
import { schema } from '@philpzo/database';
import { eq } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';

@Injectable()
export class CourierAdapterFactory {
  private adapters: Map<string, CourierAdapter> = new Map();
  private initialized: Map<string, boolean> = new Map();

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(DelhiveryAdapter) private readonly delhiveryAdapter: DelhiveryAdapter,
    @Inject(BlueDartAdapter) private readonly bluedartAdapter: BlueDartAdapter,
    @Inject(EkartAdapter) private readonly ekartAdapter: EkartAdapter,
    @Inject(XpressBeesAdapter) private readonly xpressbeesAdapter: XpressBeesAdapter,
    @Inject(ShadowfaxAdapter) private readonly shadowfaxAdapter: ShadowfaxAdapter,
    @Inject(DtdcAdapter) private readonly dtdcAdapter: DtdcAdapter,
  ) {
    this.registerAdapters();
  }

  private registerAdapters(): void {
    this.adapters.set('DELHIVERY', this.delhiveryAdapter);
    this.adapters.set('BLUEDART', this.bluedartAdapter);
    this.adapters.set('EKART', this.ekartAdapter);
    this.adapters.set('XPRESSBEES', this.xpressbeesAdapter);
    this.adapters.set('SHADOWFAX', this.shadowfaxAdapter);
    this.adapters.set('DTDC', this.dtdcAdapter);
  }

  async getAdapter(courierType: string): Promise<CourierAdapter> {
    const adapter = this.adapters.get(courierType);
    if (!adapter) {
      throw new Error(`No adapter found for courier type: ${courierType}`);
    }

    // Initialize if not already done
    if (!this.initialized.get(courierType)) {
      await this.initializeAdapter(adapter, courierType);
      this.initialized.set(courierType, true);
    }

    return adapter;
  }

  private async initializeAdapter(adapter: CourierAdapter, courierType: string): Promise<void> {
    // Get the default active courier account for this courier type
    const [courier] = await this.db
      .select()
      .from(schema.couriers)
      .where(eq(schema.couriers.type, courierType))
      .limit(1);

    if (!courier) {
      throw new Error(`Courier not found in database: ${courierType}`);
    }

    const [account] = await this.db
      .select()
      .from(schema.courierAccounts)
      .where(
        eq(schema.courierAccounts.courierId, courier.id),
        // eq(schema.courierAccounts.isDefault, true),
        // eq(schema.courierAccounts.status, 'ACTIVE'),
      )
      .orderBy(schema.courierAccounts.createdAt)
      .limit(1);

    if (!account) {
      throw new Error(`No active courier account found for: ${courierType}`);
    }

    // Initialize adapter with account credentials
    const config = account.credentials as Record<string, unknown>;
    await adapter.initialize(config);
  }

  async getAdapterForAccount(courierAccountId: string): Promise<CourierAdapter> {
    const [account] = await this.db
      .select({
        account: schema.courierAccounts,
        courier: schema.couriers,
      })
      .from(schema.courierAccounts)
      .leftJoin(schema.couriers, eq(schema.courierAccounts.courierId, schema.couriers.id))
      .where(eq(schema.courierAccounts.id, courierAccountId))
      .limit(1);

    if (!account || !account.courier) {
      throw new Error(`Courier account not found: ${courierAccountId}`);
    }

    const adapter = this.adapters.get(account.courier.type);
    if (!adapter) {
      throw new Error(`No adapter found for courier type: ${account.courier.type}`);
    }

    // Initialize with specific account credentials
    const config = account.account.credentials as Record<string, unknown>;
    await adapter.initialize(config);

    return adapter;
  }

  getSupportedCourierTypes(): string[] {
    return Array.from(this.adapters.keys());
  }

  hasAdapter(courierType: string): boolean {
    return this.adapters.has(courierType);
  }
}