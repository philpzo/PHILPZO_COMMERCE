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
  CreateQuestionDto,
  AnswerQuestionDto,
  ModerateQuestionDto,
  VoteAnswerDto,
  GetQuestionsDto,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { OrdersFulfilmentPrincipal } from './orders-fulfilment.types';
import type { OrdersFulfilmentRequestMeta } from './orders-fulfilment.types';

@Injectable()
export class QuestionService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
  ) {}

  async getQuestions(query: any): Promise<any> {
    const conditions = [];
    if (query.productId) {
      // Filter by product
    }
    if (query.status) {
      // Filter by status
    }

    const offset = (query.page - 1) * query.limit;
    const rows = await this.db
      .select()
      .from(schema.questions)
      .where(conditions.length ? 1 : 0) // Simplified
      .orderBy(desc(schema.questions.createdAt))
      .limit(query.limit)
      .offset(offset);

    return { items: rows, pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
  }

  async getQuestion(id: string): Promise<any> {
    const [question] = await this.db
      .select()
      .from(schema.questions)
      .where(eq(schema.questions.id, id))
      .limit(1);

    if (!question.length) {
      throw new NotFoundException({ code: 'QUESTION_NOT_FOUND', message: 'Question not found' });
    }

    const questionData = question[0];

    const answers = await this.db
      .select()
      .from(schema.answers)
      .where(eq(schema.answers.questionId, id))
      .orderBy(schema.answers.createdAt);

    return {
      ...questionData,
      answers,
    };
  }

  async createQuestion(
    principal: any,
    dto: { productId: string; question: string },
    ctx: any,
  ): Promise<any> {
    const [product] = await this.db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, dto.productId))
      .limit(1);

    if (!product.length) {
      throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'Product not found' });
    }

    const [created] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.questions)
        .values({
          productId: dto.productId,
          userId: principal.userId,
          question: dto.question,
          status: 'PENDING',
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'QUESTION_CREATED',
          targetType: 'question',
          targetId: rows[0]?.id ?? null,
          realm: principal.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { productId: dto.productId },
        },
        tx,
      );

      return rows;
    });

    return created;
  }

  async getQuestion(id: string): Promise<any> {
    const [question] = await this.db
      .select()
      .from(schema.questions)
      .where(eq(schema.questions.id, id))
      .limit(1);

    if (!question.length) {
      throw new NotFoundException({ code: 'QUESTION_NOT_FOUND', message: 'Question not found' });
    }

    const questionData = question[0];

    const answers = await this.db
      .select()
      .from(schema.answers)
      .where(eq(schema.answers.questionId, id))
      .orderBy(schema.answers.createdAt);

    return {
      ...questionData,
      answers,
    };
  }

  async answerQuestion(
    principal: any,
    dto: { questionId: string; answer: string },
    ctx: any,
  ): Promise<any> {
    const [question] = await this.db
      .select()
      .from(schema.questions)
      .where(eq(schema.questions.id, dto.questionId))
      .limit(1);

    if (!question.length) {
      throw new NotFoundException({ code: 'QUESTION_NOT_FOUND', message: 'Question not found' });
    }

    if (question[0].status !== 'APPROVED') {
      throw new BadRequestException({
        code: 'QUESTION_NOT_APPROVED',
        message: 'Cannot answer unapproved question',
      });
    }

    const [created] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.answers)
        .values({
          questionId: dto.questionId,
          userId: principal.userId,
          answer: dto.answer,
          status: 'PENDING',
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'ANSWER_CREATED',
          targetType: 'answer',
          targetId: rows[0]?.id ?? null,
          realm: principal.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { questionId: dto.questionId },
        },
        tx,
      );

      return rows;
    });

    return created;
  }

  async moderateQuestion(
    principal: any,
    questionId: string,
    dto: { decision: 'APPROVED' | 'REJECTED'; reason?: string },
    ctx: any,
  ): Promise<any> {
    if (principal.realm !== 'admin') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Question moderation requires admin privileges' });
    }

    const [question] = await this.db
      .select()
      .from(schema.questions)
      .where(eq(schema.questions.id, questionId))
      .limit(1);

    if (!question.length) {
      throw new NotFoundException({ code: 'QUESTION_NOT_FOUND', message: 'Question not found' });
    }

    if (dto.decision !== 'APPROVED' && !dto.reason) {
      throw new BadRequestException({
        code: 'REASON_REQUIRED',
        message: 'Reason is required for rejection',
      });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.questions)
        .set({
          status: dto.decision,
          moderatedBy: principal.userId,
          moderatedAt: now,
          moderationReason: dto.reason ?? null,
          updatedAt: now,
        })
        .where(eq(schema.questions.id, questionId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: `QUESTION_${dto.decision}`,
          targetType: 'question',
          targetId: questionId,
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

  async voteAnswer(
    principal: any,
    answerId: string,
    dto: { helpful: boolean },
    ctx: any,
  ): Promise<any> {
    const [answer] = await this.db
      .select()
      .from(schema.answers)
      .where(eq(schema.answers.id, answerId))
      .limit(1);

    if (!answer.length) {
      throw new NotFoundException({ code: 'ANSWER_NOT_FOUND', message: 'Answer not found' });
    }

    if (answer[0].userId === principal.userId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Cannot vote on your own answer' });
    }

    // Check if already voted
    const [existingVote] = await this.db
      .select()
      .from(schema.answerVotes)
      .where(and(eq(schema.answerVotes.answerId, answerId), eq(schema.answerVotes.userId, principal.userId)))
      .limit(1);

    if (existingVote.length > 0) {
      // Update existing vote
      await this.db
        .update(schema.answerVotes)
        .set({ helpful: dto.helpful, updatedAt: new Date() })
        .where(eq(schema.answerVotes.id, existingVote[0].id));
    } else {
      await this.db.insert(schema.answerVotes).values({
        answerId,
        userId: principal.userId,
        helpful: dto.helpful,
      });
    }

    // Update helpful/not helpful counts
    const helpfulCount = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.answerVotes)
      .where(and(eq(schema.answerVotes.answerId, answerId), eq(schema.answerVotes.helpful, true)));

    const notHelpfulCount = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.answerVotes)
      .where(and(eq(schema.answerVotes.answerId, answerId), eq(schema.answerVotes.helpful, false)));

    await this.db
      .update(schema.answers)
      .set({
        helpfulCount: helpfulCount[0]?.count || 0,
        notHelpfulCount: notHelpfulCount[0]?.count || 0,
        updatedAt: new Date(),
      })
      .where(eq(schema.answers.id, answerId));

    return { success: true };
  }
}