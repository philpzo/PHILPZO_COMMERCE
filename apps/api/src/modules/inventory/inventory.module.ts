import { Module } from '@nestjs/common';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { InventoryReservationService } from './inventory-reservation.service';
import { InventoryMovementService } from './inventory-movement.service';
import { InventoryTransferService } from './inventory-transfer.service';
import { InventoryBalanceService } from './inventory-balance.service';
import { IdentityModule } from '../identity/identity.module';

@Module({
  imports: [IdentityModule],
  controllers: [InventoryController],
  providers: [
    InventoryService,
    InventoryReservationService,
    InventoryMovementService,
    InventoryTransferService,
    InventoryBalanceService,
  ],
  exports: [
    InventoryService,
    InventoryReservationService,
    InventoryMovementService,
    InventoryTransferService,
    InventoryBalanceService,
  ],
})
export class InventoryModule {}