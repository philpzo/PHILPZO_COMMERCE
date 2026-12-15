import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AdjustStockDto,
  ConfirmReservationDto,
  CreateStoreDto,
  CreateWarehouseDto,
  InventoryQueryDto,
  ReceiveTransferDto,
  ReleaseReservationDto,
  ReserveStockDto,
  TransferStockDto,
  UpdateStoreDto,
  UpdateWarehouseDto,
  type AdjustStockDto,
  type ConfirmReservationDto,
  type CreateStoreDto,
  type CreateWarehouseDto,
  type InventoryQueryDto,
  type ReceiveTransferDto,
  type ReleaseReservationDto,
  type ReserveStockDto,
  type TransferStockDto,
  type UpdateStoreDto,
  type UpdateWarehouseDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { RequireInventoryScope, RequirePermissions } from '../identity/guards/decorators';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { InventoryService } from './inventory.service';
import type { RequestWithPrincipal } from '../identity/identity.types';
import { RequireInventoryScope } from './inventory.decorators';

function extractMeta(req: RequestWithPrincipal) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Inventory & Warehouse')
@ApiBearerAuth()
@Controller('inventory')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class InventoryController {
  constructor(@Inject(InventoryService) private readonly inventoryService: InventoryService) {}

  // ==================== WAREHOUSE MANAGEMENT ====================

  @Post('warehouses')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('admin:warehouse:manage')
  @ApiOperation({ summary: 'Create a new warehouse (Admin only)' })
  createWarehouse(
    @Body(new ZodValidationPipe(CreateWarehouseSchema)) dto: CreateWarehouseDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.inventoryService.createWarehouse(req.principal!, dto, extractMeta(req));
  }

  @Get('warehouses')
  @RequirePermissions('admin:warehouse:read')
  @ApiOperation({ summary: 'List warehouses (Admin only)' })
  listWarehouses(@Query('status') status?: string) {
    return this.inventoryService.listWarehouses(status);
  }

  @Get('warehouses/:id')
  @RequirePermissions('admin:warehouse:read')
  @ApiOperation({ summary: 'Get warehouse details (Admin only)' })
  getWarehouse(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.inventoryService.getWarehouse(id);
  }

  @Patch('warehouses/:id')
  @RequirePermissions('admin:warehouse:manage')
  @ApiOperation({ summary: 'Update warehouse (Admin only)' })
  updateWarehouse(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(UpdateWarehouseSchema)) dto: UpdateWarehouseDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.inventoryService.updateWarehouse(req.principal!, id, dto, extractMeta(req));
  }

  // ==================== STORE MANAGEMENT ====================

  @Post('stores')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('operations:location:write')
  @RequireInventoryScope({ locationType: 'STORE' })
  @ApiOperation({ summary: 'Create a new store/dark store (Operations + Admin)' })
  createStore(
    @Body(new ZodValidationPipe(CreateStoreSchema)) dto: CreateStoreDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.inventoryService.createStore(req.principal!, dto, extractMeta(req));
  }

  @Get('stores')
  @RequirePermissions('operations:location:read')
  @ApiOperation({ summary: 'List stores/dark stores (Operations + Admin)' })
  listStores(@Query('warehouseId') warehouseId?: string, @Query('status') status?: string) {
    return this.inventoryService.listStores(warehouseId, status);
  }

  @Get('stores/:id')
  @RequirePermissions('operations:location:read')
  @RequireInventoryScope({ locationType: 'STORE', locationId: req => req.params.id })
  @ApiOperation({ summary: 'Get store details (Operations + Admin)' })
  getStore(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.inventoryService.getStore(id);
  }

  // ==================== INVENTORY BALANCES ====================

  @Get('balances')
  @RequirePermissions('operations:inventory:read')
  @ApiOperation({ summary: 'Query inventory balances across locations' })
  getBalances(@Query() query: InventoryQueryDto) {
    return this.inventoryService.getBalances(query);
  }

  @Get('balances/:id')
  @RequirePermissions('operations:inventory:read')
  @RequireInventoryScope({ locationType: 'STORE', locationId: req => req.params.id }) // Simplified - should check both store/warehouse
  @ApiOperation({ summary: 'Get specific inventory balance' })
  getBalance(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.inventoryService.getBalance(id);
  }

  // ==================== STOCK ADJUSTMENTS ====================

  @Post('adjust')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:inventory:write')
  @ApiOperation({ summary: 'Adjust stock levels (receive, adjust, damage, etc.)' })
  adjustStock(
    @Body(new ZodValidationPipe(AdjustStockSchema)) dto: AdjustStockDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.inventoryService.adjustStock(req.principal!, dto, extractMeta(req));
  }

  // ==================== RESERVATIONS ====================

  @Post('reserve')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('vendor:offer:write')
  @ApiOperation({ summary: 'Reserve stock for an order (idempotent)' })
  reserveStock(
    @Body(new ZodValidationPipe(ReserveStockSchema)) dto: ReserveStockDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.inventoryService.reserveStock(req.principal!, dto, extractMeta(req));
  }

  @Post('reservations/:id/confirm')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('vendor:offer:write')
  @ApiOperation({ summary: 'Confirm a reservation (converts to CONFIRMED)' })
  confirmReservation(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(ConfirmReservationSchema)) dto: ConfirmReservationDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.inventoryService.confirmReservation(req.principal!, { ...dto, reservationId: id }, extractMeta(req));
  }

  @Post('reservations/:id/release')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('vendor:offer:write')
  @ApiOperation({ summary: 'Release a reservation (stock returned to available)' })
  releaseReservation(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(ReleaseReservationSchema)) dto: ReleaseReservationDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.inventoryService.releaseReservation(req.principal!, { ...dto, reservationId: id }, extractMeta(req));
  }

  // ==================== TRANSFERS ====================

  @Post('transfers')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('operations:inventory:write')
  @ApiOperation({ summary: 'Create a stock transfer between locations' })
  createTransfer(
    @Body(new ZodValidationPipe(TransferStockSchema)) dto: TransferStockDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.inventoryService.createTransfer(req.principal!, dto, extractMeta(req));
  }

  @Post('transfers/:id/receive')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:inventory:write')
  @ApiOperation({ summary: 'Receive a stock transfer' })
  receiveTransfer(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(ReceiveTransferSchema)) dto: ReceiveTransferDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.inventoryService.receiveTransfer(req.principal!, { ...dto, transferId: id }, extractMeta(req));
  }

  // ==================== QUERIES ====================

  @Get('movements/:balanceId')
  @RequirePermissions('operations:inventory:read')
  @ApiOperation({ summary: 'Get inventory movement history for a balance' })
  getMovements(
    @Param('balanceId', new ParseUUIDPipe()) balanceId: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.inventoryService.getMovements(balanceId, limit ? Number(limit) : 50, offset ? Number(offset) : 0);
  }

  @Get('transfers')
  @RequirePermissions('operations:inventory:read')
  @ApiOperation({ summary: 'List stock transfers' })
  getTransfers(
    @Query('status') status?: string,
    @Query('fromLocationId') fromLocationId?: string,
    @Query('toLocationId') toLocationId?: string,
  ) {
    return this.inventoryService.getTransfers({ status, fromLocationId, toLocationId });
  }

  @Get('reservations')
  @RequirePermissions('vendor:offer:read')
  @ApiOperation({ summary: 'List reservations' })
  getReservations(
    @Query('orderId') orderId?: string,
    @Query('variantId') variantId?: string,
    @Query('status') status?: string,
  ) {
    return this.inventoryService.getReservations({ orderId, variantId, status });
  }
}