import { SetMetadata } from '@nestjs/common';

export const INVENTORY_SCOPE_KEY = 'inventory:scope';

export const RequireInventoryScope = (locationType: 'STORE' | 'WAREHOUSE', locationId?: string) =>
  SetMetadata(INVENTORY_SCOPE_KEY, { locationType, locationId });