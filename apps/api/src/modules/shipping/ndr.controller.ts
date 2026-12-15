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
  CreateNdrCaseSchema,
  ResolveNdrCaseSchema,
  GetNdrCasesSchema,
  type CreateNdrCaseDto,
  type ResolveNdrCaseDto,
  type GetNdrCasesDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { NdrService } from './ndr.service';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Shipping - NDR Cases')
@ApiBearerAuth()
@Controller('shipping/ndr')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class NdrController {
  constructor(@Inject(NdrService) private readonly ndrService: any) {}

  @Get()
  @RequirePermissions('operations:ndr:read')
  @ApiOperation({ summary: 'List NDR cases' })
  getNdrCases(
    @Query(new ZodValidationPipe(GetNdrCasesSchema)) query: GetNdrCasesDto,
    @Req() req: any,
  ) {
    return this.ndrService.getNdrCases(req.principal!, query);
  }

  @Get(':id')
  @RequirePermissions('operations:ndr:read')
  @ApiOperation({ summary: 'Get NDR case details' })
  getNdrCase(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.ndrService.getNdrCase(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('operations:ndr:write')
  @ApiOperation({ summary: 'Create NDR case (Operations)' })
  createNdrCase(
    @Body(new ZodValidationPipe(CreateNdrCaseSchema)) dto: CreateNdrCaseDto,
    @Req() req: any,
  ) {
    return this.ndrService.createNdrCase(req.principal!, dto, extractMeta(req));
  }

  @Patch(':id/resolve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:ndr:write')
  @ApiOperation({ summary: 'Resolve NDR case (Operations)' })
  resolveNdrCase(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(ResolveNdrCaseSchema)) dto: ResolveNdrCaseDto,
    @Req() req: any,
  ) {
    return this.ndrService.resolveNdrCase(req.principal!, id, dto, extractMeta(req));
  }
}