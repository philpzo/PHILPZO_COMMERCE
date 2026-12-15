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
  ApproveRefundSchema,
  CreateRefundSchema,
  RejectRefundSchema,
  type ApproveRefundDto,
  type CreateRefundDto,
  type RejectRefundDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { RefundService } from './refund.service';
import type { RequestWithPrincipal } from '../identity/identity.types';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Refunds')
@ApiBearerAuth()
@Controller('refunds')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class RefundController {
  constructor(@Inject(RefundService) private readonly refundService: any) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('vendor:offer:write')
  @ApiOperation({ summary: 'Create a refund for a captured payment' })
  createRefund(
    @Body(new ZodValidationPipe(CreateRefundSchema)) dto: any,
    @Req() req: any,
  ) {
    return this.refundService.createRefund(req.principal!, dto, extractMeta(req));
  }

  @Patch(':id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('admin:refund:approve')
  @ApiOperation({ summary: 'Approve a refund (Admin/Operations)' })
  approveRefund(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(ApproveRefundSchema)) dto: any,
    @Req() req: any,
  ) {
    return this.refundService.approveRefund(req.principal!, { ...dto, refundId: id }, extractMeta(req));
  }

  @Patch(':id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('admin:refund:approve')
  @ApiOperation({ summary: 'Reject a refund (Admin/Operations)' })
  rejectRefund(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(RejectRefundSchema)) dto: any,
    @Req() req: any,
  ) {
    return this.refundService.rejectRefund(req.principal!, { ...dto, refundId: id }, extractMeta(req));
  }

  @Get()
  @RequirePermissions('vendor:offer:read')
  @ApiOperation({ summary: 'List refunds' })
  listRefunds(
    @Query('paymentIntentId') paymentIntentId?: string,
    @Query('orderId') orderId?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.refundService.listRefunds({ paymentIntentId, orderId, status });
  }
}