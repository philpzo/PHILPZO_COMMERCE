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
  CancelOrderSchema,
  CreateReturnSchema,
  ApproveReturnSchema,
  GetOrdersSchema,
  type CancelOrderDto,
  type CreateReturnDto,
  type ApproveReturnDto,
  type GetOrdersDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { OrderService } from './order.service';
import type { RequestWithPrincipal } from '../identity/identity.types';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Orders')
@ApiBearerAuth()
@Controller('orders')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class OrderController {
  constructor(@Inject(OrderService) private readonly orderService: OrderService) {}

  @Get()
  @RequirePermissions('me:read')
  @ApiOperation({ summary: 'Get user orders with pagination' })
  getOrders(
    @Query(new ZodValidationPipe(GetOrdersSchema)) query: GetOrdersDto,
    @Req() req: any,
  ) {
    return this.orderService.getOrders(req.principal!, query);
  }

  @Get(':id')
  @RequirePermissions('me:read')
  @ApiOperation({ summary: 'Get order details' })
  getOrder(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
  ) {
    // Implementation would fetch order details
    return { id, message: 'Not implemented yet' };
  }

  @Patch(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Cancel an order (full or partial)' })
  cancelOrder(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(CancelOrderSchema)) dto: CancelOrderDto,
    @Req() req: any,
  ) {
    return this.orderService.cancelOrder(req.principal!, { ...dto, orderId: id }, extractMeta(req));
  }

  @Post('returns')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Request a return for an order item' })
  createReturn(
    @Body(new ZodValidationPipe(CreateReturnSchema)) dto: CreateReturnDto,
    @Req() req: any,
  ) {
    return this.orderService.createReturn(req.principal!, dto, extractMeta(req));
  }

  @Patch('returns/:returnId/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('admin:return:approve')
  @ApiOperation({ summary: 'Approve a return request (Admin/Operations)' })
  approveReturn(
    @Param('returnId', new ParseUUIDPipe()) returnId: string,
    @Body(new ZodValidationPipe(ApproveReturnSchema)) dto: ApproveReturnDto,
    @Req() req: any,
  ) {
    return this.orderService.approveReturn(req.principal!, { ...dto, returnId }, extractMeta(req));
  }
}