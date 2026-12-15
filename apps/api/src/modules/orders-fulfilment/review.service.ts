import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type {
  CreateReviewDto,
  UpdateReviewDto,
  ModerateReviewDto,
  CreateQuestionDto,
  AnswerQuestionDto,
  ModerateQuestionDto,
  VoteReviewDto,
  VoteAnswerDto,
  GetReviewsDto,
  GetQuestionsDto,
  ReviewStatus,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { OrdersFulfilmentPrincipal } from './orders-fulfilment.types';
import type { OrdersFulfilmentRequestMeta } from './orders-fulfilment.types';

@Injectable()
export class ReviewService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
  ) {}

  async getReviews(query: GetReviewsDto): Promise<any> {
    const conditions = [];
    if (query.productId) conditions.push(eq(schema.reviews.productId, query.productId));
    if (query.orderItemId) conditions.push(eq(schema.reviews.orderItemId, query.orderItemId));
    if (query.status) conditions.push(eq(schema.reviews.status, query.status));
    if (query.rating) conditions.push(eq(schema.reviews.rating, query.rating));

    const offset = (query.page - 1) * query.limit;
    const orderExpr =
      query.sort === 'newest'
        ? desc(schema.reviews.createdAt)
        : query.sort === 'oldest'
        ? schema.reviews.createdAt
        : query.sort === 'highest_rated'
        ? desc(schema.reviews.rating)
        : query.sort === 'lowest_rated'
        ? schema.reviews.rating
        : desc(schema.reviews.helpfulCount);

    const [countRow] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.reviews)
      .where(conditions.length ? 1 : 0);

    const total = countRow?.count ?? 0;

    const rows = await this.db
      .select({
        review: schema.reviews,
        user: {
          id: schema.users.id,
          fullName: schema.users.fullName,
          avatarUrl: schema.users.avatarUrl,
        },
        orderItem: {
          id: schema.orderItems.id,
          productVariantId: schema.orderItems.productVariantId,
        },
      })
      .from(schema.reviews)
      .leftJoin(schema.users, eq(schema.reviews.userId, schema.users.id))
      .leftJoin(schema.orderItems, eq(schema.reviews.orderItemId, schema.orderItems.id))
      .where(conditions.length ? 1 : 0)
      .orderBy(orderExpr)
      .limit(query.limit)
      .offset(offset);

    const items = rows.map((r) => ({
      ...r.review,
      user: r.user,
      orderItem: r.orderItem,
    }));

    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  async getReview(id: string): Promise<any> {
    const [review] = await this.db
      .select({
        review: schema.reviews,
        user: {
          id: schema.users.id,
          fullName: schema.users.fullName,
          avatarUrl: schema.users.avatarUrl,
        },
        orderItem: {
          id: schema.orderItems.id,
          productVariantId: schema.orderItems.productVariantId,
          productName: schema.products.name,
          variantTitle: schema.productVariants.title,
        },
      })
      .from(schema.reviews)
      .leftJoin(schema.users, eq(schema.reviews.userId, schema.users.id))
      .leftJoin(schema.orderItems, eq(schema.reviews.orderItemId, schema.orderItems.id))
      .leftJoin(schema.productVariants, eq(schema.orderItems.productVariantId, schema.productVariants.id))
      .leftJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
      .where(eq(schema.reviews.id, id))
      .limit(1);

    if (!review.length) {
      throw new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'Review not found' });
    }

    return review[0];
  }

  async createReview(
    principal: any,
    dto: { orderItemId: string; rating: number; title?: string; content: string; images?: string[]; videoUrl?: string },
    ctx: any,
  ): Promise<any> {
    const [orderItem] = await this.db
      .select()
      .from(schema.orderItems)
      .where(eq(schema.orderItems.id, dto.orderItemId))
      .limit(1);

    if (!orderItem.length) {
      throw new NotFoundException({ code: 'ORDER_ITEM_NOT_FOUND', message: 'Order item not found' });
    }

    const item = orderItem[0];
    if (item.fulfilledQuantity === 0) {
      throw new BadRequestException({
        code: 'ITEM_NOT_DELIVERED',
        message: 'Can only review delivered items',
      });
    }

    // Check if user already reviewed this item
    const [existing] = await this.db
      .select()
      .from(schema.reviews)
      .where(and(eq(schema.reviews.orderItemId, dto.orderItemId), eq(schema.reviews.userId, principal.userId)))
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictException({
        code: 'REVIEW_ALREADY_EXISTS',
        message: 'You have already reviewed this item',
      });
    }

    const [created] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.reviews)
        .values({
          orderItemId: dto.orderItemId,
          userId: principal.userId,
          rating: dto.rating,
          title: dto.title ?? null,
          content: dto.content,
          images: dto.images ?? null,
          videoUrl: dto.videoUrl ?? null,
          status: 'PENDING',
          helpfulCount: 0,
          notHelpfulCount: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'REVIEW_CREATED',
          targetType: 'review',
          targetId: rows[0]?.id ?? null,
          realm: principal.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { rating: dto.rating, orderItemId: dto.orderItemId },
        },
        tx,
      );

      return rows;
    });

    return created;
  }

  async updateReview(
    principal: any,
    reviewId: string,
    dto: { rating?: number; title?: string; content?: string; images?: string[]; videoUrl?: string },
    ctx: any,
  ): Promise<any> {
    const [review] = await this.db
      .select()
      .from(schema.reviews)
      .where(eq(schema.reviews.id, reviewId))
      .limit(1);

    if (!review.length) {
      throw new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'Review not found' });
    }

    if (review[0].userId !== principal.userId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'You can only edit your own reviews' });
    }

    if (review[0].status !== 'PENDING' && review[0].status !== 'APPROVED') {
      throw new ConflictException({
        code: 'REVIEW_NOT_EDITABLE',
        message: `Cannot edit review in state ${review[0].status}`,
      });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.reviews)
        .set({
          ...(dto.rating !== undefined ? { rating: dto.rating } : {}),
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.content !== undefined ? { content: dto.content } : {}),
          ...(dto.images !== undefined ? { images: dto.images } : {}),
          ...(dto.videoUrl !== undefined ? { videoUrl: dto.videoUrl } : {}),
          updatedAt: now,
        })
        .where(eq(schema.reviews.id, reviewId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'REVIEW_UPDATED',
          targetType: 'review',
          targetId: reviewId,
          realm: principal.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { fieldsUpdated: Object.keys(dto) },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }

  async deleteReview(principal: any, reviewId: string, ctx: any): Promise<any> {
    const [review] = await this.db
      .select()
      .from(schema.reviews)
      .where(eq(schema.reviews.id, reviewId))
      .limit(1);

    if (!review.length) {
      throw new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'Review not found' });
    }

    if (review[0].userId !== principal.userId && principal.realm !== 'admin') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'You can only delete your own reviews' });
    }

    await this.db
      .update(schema.reviews)
      .set({ status: 'HIDDEN', updatedAt: new Date() })
      .where(eq(schema.reviews.id, reviewId));

    await this.auditService.record({
      actorUserId: principal.userId,
      actorRealm: principal.realm,
      action: 'REVIEW_DELETED',
      targetType: 'review',
      targetId: reviewId,
      realm: principal.realm,
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });

    return { deleted: true };
  }

  async voteReview(
    principal: any,
    reviewId: string,
    dto: { helpful: boolean },
    ctx: any,
  ): Promise<any> {
    const [review] = await this.db
      .select()
      .from(schema.reviews)
      .where(eq(schema.reviews.id, reviewId))
      .limit(1);

    if (!review.length) {
      throw new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'Review not found' });
    }

    if (review[0].userId === principal.userId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Cannot vote on your own review' });
    }

    // Check if already voted
    const [existingVote] = await this.db
      .select()
      .from(schema.reviewVotes)
      .where(and(eq(schema.reviewVotes.reviewId, reviewId), eq(schema.reviewVotes.userId, principal.userId)))
      .limit(1);

    if (existingVote.length > 0) {
      // Update existing vote
      await this.db
        .update(schema.reviewVotes)
        .set({ helpful: dto.helpful, updatedAt: new Date() })
        .where(eq(schema.reviewVotes.id, existingVote[0].id));
    } else {
      await this.db.insert(schema.reviewVotes).values({
        reviewId,
        userId: principal.userId,
        helpful: dto.helpful,
      });
    }

    // Update helpful/not helpful counts
    const [review] = await this.db
      .select()
      .from(schema.reviews)
      .where(eq(schema.reviews.id, reviewId))
      .limit(1);

    const helpfulCount = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.reviewVotes)
      .where(and(eq(schema.reviewVotes.reviewId, reviewId), eq(schema.reviewVotes.helpful, true)));

    const notHelpfulCount = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.reviewVotes)
      .where(and(eq(schema.reviewVotes.reviewId, reviewId), eq(schema.reviewVotes.helpful, false)));

    await this.db
      .update(schema.reviews)
      .set({
        helpfulCount: helpfulCount[0]?.count || 0,
        notHelpfulCount: notHelpfulCount[0]?.count || 0,
        updatedAt: new Date(),
      })
      .where(eq(schema.reviews.id, reviewId));

    return { success: true };
  }

  async moderateReview(
    actor: any,
    reviewId: string,
    dto: { decision: 'APPROVED' | 'REJECTED' | 'HIDDEN'; reason?: string },
    ctx: any,
  ): Promise<any> {
    if (actor.realm !== 'admin') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Review moderation requires admin privileges' });
    }

    const [review] = await this.db
      .select()
      .from(schema.reviews)
      .where(eq(schema.reviews.id, reviewId))
      .limit(1);

    if (!review.length) {
      throw new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'Review not found' });
    }

    if (dto.decision !== 'APPROVED' && !dto.reason) {
      throw new BadRequestException({
        code: 'REASON_REQUIRED',
        message: 'Reason is required for rejection or hiding',
      });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.reviews)
        .set({
          status: dto.decision,
          moderatedBy: actor.userId,
          moderatedAt: now,
          moderationReason: dto.reason ?? null,
          updatedAt: now,
        })
        .where(eq(schema.reviews.id, reviewId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: 'admin',
          action: `REVIEW_${dto.decision}`,
          targetType: 'review',
          targetId: reviewId,
          realm: 'admin',
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { reason: dto.reason ?? null },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }

  // Q&A methods
  async getQuestions(query: any): Promise<any> {
    // Implementation similar to getReviews
    return { items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } };
  }

  async getQuestion(id: string): Promise<any> {
    // Implementation
    return {};
  }

  async createQuestion(
    principal: any,
    dto: { productId: string; question: string },
    ctx: any,
  ): Promise<any> {
    // Implementation
    return {};
  }

  async answerQuestion(
    principal: any,
    dto: { questionId: string; answer: string },
    ctx: any,
  ): Promise<any> {
    // Implementation
    return {};
  }

  async moderateQuestion(
    actor: any,
    questionId: string,
    dto: { decision: 'APPROVED' | 'REJECTED'; reason?: string },
    ctx: any,
  ): Promise<any> {
    // Implementation
    return {};
  }

  async voteAnswer(
    principal: any,
    answerId: string,
    dto: { helpful: boolean },
    ctx: any,
  ): Promise<any> {
    // Implementation
    return { success: true };
  }
}