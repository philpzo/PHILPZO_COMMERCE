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
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { ManifestService } from './manifest.service';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

const GenerateManifestSchema = z.object({
  courierAccountId: z.string().uuid(),
  date: z.string().date(),
  awbNumbers: z.array(z.string()).min(1).optional(),
});

type GenerateManifestDto = z.infer<typeof GenerateManifestSchema>;

@ApiTags('Shipping - Manifests')
@ApiBearerAuth()
@Controller('shipping/manifests')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class ManifestController {
  constructor(@Inject(ManifestService) private readonly manifestService: ManifestService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:manifest:write')
  @ApiOperation({ summary: 'Generate pickup manifest for a courier account and date' })
  async generateManifest(
    @Body(new ZodValidationPipe(GenerateManifestSchema)) dto: GenerateManifestDto,
    @Req() req: any,
  ) {
    if (dto.awbNumbers && dto.awbNumbers.length > 0) {
      return this.manifestService.generateManifestForAwbs(
        req.principal!,
        dto.courierAccountId,
        dto.date,
        dto.awbNumbers,
      );
    }
    return this.manifestService.generateDailyManifest(
      req.principal!,
      dto.courierAccountId,
      dto.date,
    );
  }

  @Get('pending')
  @RequirePermissions('operations:manifest:read')
  @ApiOperation({ summary: 'Get pending pickups for manifest generation' })
  async getPendingPickups(
    @Query('courierAccountId') courierAccountId: string,
    @Query('date') date: string,
  ) {
    return this.manifestService.getPendingPickups(courierAccountId, date);
  }
}