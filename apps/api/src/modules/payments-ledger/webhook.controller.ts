import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RawBodyRequest, Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { WebhookService } from './webhook.service';

@ApiTags('Webhooks')
@Controller('webhooks')
export class WebhookController {
  constructor(@Inject(WebhookService) private readonly webhookService: any) {}

  @Post('razorpay')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Razorpay webhook endpoint' })
  async handleRazorpayWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Req() req: any,
  ) {
    const gatewayId = 'razorpay-gateway-id-placeholder';
    const payload = req.rawBody ? JSON.parse(req.rawBody.toString()) : req.body;
    const headers = req.headers;

    return this.webhookService.processWebhook(gatewayId, payload, headers, {
      correlationId: req.correlationId,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    });
  }

  @Get('inbox')
  @RequirePermissions('admin:webhook:read')
  @ApiOperation({ summary: 'List webhook inbox entries (Admin only)' })
  listWebhooks(
    @Req() req: any,
    @Query('status') status?: string,
    @Query('eventType') eventType?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    // Implementation would list webhook inbox entries
    return { items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } };
  }

  @Get('inbox/:id')
  @RequirePermissions('admin:webhook:read')
  @ApiOperation({ summary: 'Get webhook inbox entry details (Admin only)' })
  getWebhook(@Param('id', new ParseUUIDPipe()) id: string) {
    return { id, message: 'Not implemented yet' };
  }
}