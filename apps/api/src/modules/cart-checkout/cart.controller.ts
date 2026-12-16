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
  AddToCartSchema,
  GetCartSchema,
  RemoveFromCartSchema,
  UpdateCartItemSchema,
  type AddToCartDto,
  type GetCartDto,
  type RemoveFromCartDto,
  type UpdateCartItemDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { RequirePermissions } from '../identity/guards/decorators';
import { CartService, type CartRequestMeta } from './cart.service';
import type { RequestWithPrincipal } from '../identity/identity.types';

function extractMeta(req: RequestWithPrincipal): CartRequestMeta {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Cart')
@ApiBearerAuth()
@Controller('cart')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
@RequirePermissions('me:read')
export class CartController {
  constructor(@Inject(CartService) private readonly cartService: CartService) {}

  @Get()
  @RequirePermissions('me:read')
  @ApiOperation({ summary: 'Get current user cart' })
  getCart(
    @Query(new ZodValidationPipe(GetCartSchema)) query: GetCartDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.cartService.getCart(req.principal!, extractMeta(req));
  }

  @Post('items')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Add item to cart' })
  addToCart(
    @Body(new ZodValidationPipe(AddToCartSchema)) body: AddToCartDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.cartService.addToCart(req.principal!, body, extractMeta(req));
  }

  @Patch('items/:cartItemId')
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Update cart item quantity' })
  updateCartItem(
    @Param('cartItemId', new ParseUUIDPipe()) cartItemId: string,
    @Body(new ZodValidationPipe(UpdateCartItemSchema)) body: UpdateCartItemDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.cartService.updateCartItem(req.principal!, cartItemId, body, extractMeta(req));
  }

  @Patch('items/:cartItemId/remove')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Remove item from cart' })
  removeFromCart(
    @Param('cartItemId', new ParseUUIDPipe()) cartItemId: string,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.cartService.removeFromCart(req.principal!, cartItemId, extractMeta(req));
  }

  @Post('clear')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Clear cart' })
  clearCart(@Req() req: RequestWithPrincipal) {
    return this.cartService.clearCart(req.principal!, extractMeta(req));
  }
}
