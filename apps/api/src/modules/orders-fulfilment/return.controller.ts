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
  CreateReturnSchema,
  ApproveReturnSchema,
  RejectReturnSchema,
  InspectReturnSchema,
  type CreateReturnDto,
  type ApproveReturnDto,
  type RejectReturnDto,
  type InspectReturnDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { ReturnService } from './return.service';
import type { RequestWithPrincipal } from '../identity/identity.types';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Returns')
@ApiBearerAuth()
@Controller('returns')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class ReturnController {
  constructor(@Inject(ReturnService) private readonly returnService: any) {}

  @Get()
  @RequirePermissions('admin:return:read')
  @ApiOperation({ summary: 'List returns (Admin/Operations)' })
  getReturns(
    @Query('status') status?: string,
    @Query('userId') userId?: string,
    @Query('vendorId') vendorId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Req() req: any,
  ) {
    return this.returnService.getReturns(req.principal!, {
      status,
      userId,
      vendorId,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @Get(':id')
  @RequirePermissions('admin:return:read')
  @ApiOperation({ summary: 'Get return details (Admin/Operations)' })
  getReturn(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.returnService.getReturn(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Request a return for an order item' })
  createReturn(
    @Body(new ZodValidationPipe(CreateReturnSchema)) dto: CreateReturnDto,
    @Req() req: any,
  ) {
    return this.returnService.createReturn(req.principal!, dto, extractMeta(req));
  }

  @Patch(':id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('admin:return:approve')
  @ApiOperation({ summary: 'Approve a return request (Admin/Operations)' })
  approveReturn(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(ApproveReturnSchema)) dto: ApproveReturnDto,
    @Req() req: any,
  ) {
    return this.returnService.approveReturn(req.principal!, { ...dto, returnId: id }, extractMeta(req));
  }

  @Patch(':id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('admin:return:approve')
  @ApiOperation({ summary: 'Reject a return request (Admin/Operations)' })
  rejectReturn(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(RejectReturnSchema)) dto: RejectReturnDto,
    @Req() req: any,
  ) {
    return this.returnService.rejectReturn(req.principal!, { ...dto, returnId: id }, extractMeta(req));
  }

  @Patch(':id/receive')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('admin:return:approve')
  @ApiOperation({ summary: 'Mark return as received (Admin/Operations)' })
  receiveReturn(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
  ) {
    return this.returnService.receiveReturn(req.principal!, id, extractMeta(req));
  }

  @Patch(':id/inspect')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('admin:return:approve')
  @ApiOperation({ summary: 'Inspect received return (Admin/Operations)' })
  inspectReturn(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(InspectReturnSchema)) dto: InspectReturnDto,
    @Req() req: any,
  ) {
    return this.returnService.inspectReturn(req.principal!, id, dto, extractMeta(req));
  }
}