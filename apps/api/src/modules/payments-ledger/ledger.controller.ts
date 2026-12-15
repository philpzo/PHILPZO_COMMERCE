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
  CreateLedgerAccountSchema,
  CreateLedgerTransactionSchema,
  CreateLedgerEntrySchema,
  type CreateLedgerAccountDto,
  type CreateLedgerTransactionDto,
  type CreateLedgerEntryDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { LedgerService } from './ledger.service';
import type { RequestWithPrincipal } from '../identity/identity.types';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Ledger')
@ApiBearerAuth()
@Controller('ledger')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class LedgerController {
  constructor(@Inject(LedgerService) private readonly ledgerService: any) {}

  @Post('accounts')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('admin:ledger:manage')
  @ApiOperation({ summary: 'Create a ledger account (Admin only)' })
  createAccount(
    @Body(new ZodValidationPipe(CreateLedgerAccountSchema)) dto: any,
    @Req() req: any,
  ) {
    return this.ledgerService.createLedgerAccount(req.principal!, dto, extractMeta(req));
  }

  @Get('accounts')
  @RequirePermissions('admin:ledger:read')
  @ApiOperation({ summary: 'List ledger accounts (Admin only)' })
  listAccounts(@Query('type') type?: string) {
    return this.ledgerService.listLedgerAccounts(type);
  }

  @Get('accounts/:id')
  @RequirePermissions('admin:ledger:read')
  @ApiOperation({ summary: 'Get ledger account details (Admin only)' })
  getAccount(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.ledgerService.getLedgerAccount(id);
  }

  @Post('transactions')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('admin:ledger:manage')
  @ApiOperation({ summary: 'Post a ledger transaction (Admin only)' })
  createTransaction(
    @Body(new ZodValidationPipe(CreateLedgerTransactionSchema)) dto: any,
    @Req() req: any,
  ) {
    return this.ledgerService.createLedgerTransaction(req.principal!, dto, extractMeta(req));
  }

  @Get('transactions')
  @RequirePermissions('admin:ledger:read')
  @ApiOperation({ summary: 'List ledger transactions (Admin only)' })
  listTransactions(
    @Query('accountId') accountId?: string,
    @Query('referenceType') referenceType?: string,
    @Query('referenceId') referenceId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.ledgerService.listTransactions({
      accountId,
      referenceType,
      referenceId,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @Get('transactions/:id')
  @RequirePermissions('admin:ledger:read')
  @ApiOperation({ summary: 'Get ledger transaction details (Admin only)' })
  getTransaction(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.ledgerService.getLedgerTransaction(id);
  }

  @Get('accounts/:id/balance')
  @RequirePermissions('admin:ledger:read')
  @ApiOperation({ summary: 'Get ledger account balance (Admin only)' })
  getBalance(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query('asOf') asOf?: string,
  ) {
    return this.ledgerService.getAccountBalance(id, asOf ? new Date(asOf) : undefined);
  }
}