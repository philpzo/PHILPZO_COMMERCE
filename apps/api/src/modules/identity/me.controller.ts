import { Body, Controller, Get, Inject, Patch, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UpdateMeSchema, type UpdateMe } from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from './guards/auth.guard';
import { RequirePermissions } from './guards/decorators';
import { PolicyGuard } from './guards/policy.guard';
import { IdentityService } from './identity.service';
import type { RequestWithPrincipal } from './identity.types';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('me')
@UseGuards(AuthGuard, PolicyGuard)
export class MeController {
  constructor(@Inject(IdentityService) private readonly identityService: IdentityService) {}

  @Get()
  @RequirePermissions('me:read')
  @ApiOperation({ summary: 'Return authenticated principal profile and active realm scopes' })
  getMe(@Req() req: RequestWithPrincipal) {
    return this.identityService.getMe(req.principal!);
  }

  @Patch()
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Update own profile fields' })
  updateMe(
    @Body(new ZodValidationPipe(UpdateMeSchema)) body: UpdateMe,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.identityService.updateMe(req.principal!, body, {
      correlationId: req.correlationId,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    });
  }
}
