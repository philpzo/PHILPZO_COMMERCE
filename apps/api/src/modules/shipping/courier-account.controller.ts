import {
  Body,
  Controller,
  Delete,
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
  CreateCourierAccountSchema,
  UpdateCourierAccountSchema,
  TestCourierAccountSchema,
  type CreateCourierAccountDto,
  type UpdateCourierAccountDto,
  type TestCourierAccountDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { CourierAccountService } from './courier-account.service';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Shipping - Courier Accounts')
@ApiBearerAuth()
@Controller('shipping/courier-accounts')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class CourierAccountController {
  constructor(@Inject(CourierAccountService) private readonly courierAccountService: any) {}

  @Get()
  @RequirePermissions('admin:courier_account:read')
  @ApiOperation({ summary: 'List courier accounts' })
  getCourierAccounts(
    @Query('courierId') courierId?: string,
    @Query('vendorId') vendorId?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Req() req: any,
  ) {
    return this.courierAccountService.getCourierAccounts(req.principal!, {
      courierId,
      vendorId,
      status,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @Get(':id')
  @RequirePermissions('admin:courier_account:read')
  @ApiOperation({ summary: 'Get courier account details' })
  getCourierAccount(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.courierAccountService.getCourierAccount(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('admin:courier_account:write')
  @ApiOperation({ summary: 'Create courier account (Admin)' })
  createCourierAccount(
    @Body(new ZodValidationPipe(CreateCourierAccountSchema)) dto: CreateCourierAccountDto,
    @Req() req: any,
  ) {
    return this.courierAccountService.createCourierAccount(req.principal!, dto, extractMeta(req));
  }

  @Patch(':id')
  @RequirePermissions('admin:courier_account:write')
  @ApiOperation({ summary: 'Update courier account (Admin)' })
  updateCourierAccount(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(UpdateCourierAccountSchema)) dto: UpdateCourierAccountDto,
    @Req() req: any,
  ) {
    return this.courierAccountService.updateCourierAccount(req.principal!, id, dto, extractMeta(req));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('admin:courier_account:write')
  @ApiOperation({ summary: 'Delete courier account (Admin)' })
  deleteCourierAccount(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
  ) {
    return this.courierAccountService.deleteCourierAccount(req.principal!, id, extractMeta(req));
  }

  @Post('test')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('admin:courier_account:write')
  @ApiOperation({ summary: 'Test courier account connection (Admin)' })
  testCourierAccount(
    @Body(new ZodValidationPipe(TestCourierAccountSchema)) dto: TestCourierAccountDto,
    @Req() req: any,
  ) {
    return this.courierAccountService.testCourierAccount(req.principal!, dto, extractMeta(req));
  }
}