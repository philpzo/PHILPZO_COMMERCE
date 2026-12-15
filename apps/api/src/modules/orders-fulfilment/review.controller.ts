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
  CreateReviewSchema,
  UpdateReviewSchema,
  ModerateReviewSchema,
  CreateQuestionSchema,
  AnswerQuestionSchema,
  ModerateQuestionSchema,
  VoteReviewSchema,
  VoteAnswerSchema,
  GetReviewsSchema,
  GetQuestionsSchema,
  type CreateReviewDto,
  type UpdateReviewDto,
  type ModerateReviewDto,
  type CreateQuestionDto,
  type AnswerQuestionDto,
  type ModerateQuestionDto,
  type VoteReviewDto,
  type VoteAnswerDto,
  type GetReviewsDto,
  type GetQuestionsDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { ReviewService } from './review.service';
import { QuestionService } from './question.service';
import type { RequestWithPrincipal } from '../identity/identity.types';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Reviews & Q&A')
@ApiBearerAuth()
@Controller('reviews')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class ReviewController {
  constructor(
    @Inject(ReviewService) private readonly reviewService: any,
    @Inject(QuestionService) private readonly questionService: any,
  ) {}

  @Get()
  @RequirePermissions('me:read')
  @ApiOperation({ summary: 'Get reviews (with filters and pagination)' })
  getReviews(
    @Query(new ZodValidationPipe(GetReviewsSchema)) query: GetReviewsDto,
    @Req() req: any,
  ) {
    return this.reviewService.getReviews(query);
  }

  @Get(':id')
  @RequirePermissions('me:read')
  @ApiOperation({ summary: 'Get review details' })
  getReview(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.reviewService.getReview(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Create a review for a delivered order item' })
  createReview(
    @Body(new ZodValidationPipe(CreateReviewSchema)) dto: CreateReviewDto,
    @Req() req: any,
  ) {
    return this.reviewService.createReview(req.principal!, dto, extractMeta(req));
  }

  @Patch(':id')
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Update own review (only if PENDING or APPROVED)' })
  updateReview(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(UpdateReviewSchema)) dto: UpdateReviewDto,
    @Req() req: any,
  ) {
    return this.reviewService.updateReview(req.principal!, id, dto, extractMeta(req));
  }

  @Patch(':id/delete')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Delete own review (hides it)' })
  deleteReview(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
  ) {
    return this.reviewService.deleteReview(req.principal!, id, extractMeta(req));
  }

  @Post(':id/vote')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Vote on a review (helpful/not helpful)' })
  voteReview(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(VoteReviewSchema)) dto: VoteReviewDto,
    @Req() req: any,
  ) {
    return this.reviewService.voteReview(req.principal!, id, dto, extractMeta(req));
  }

  @Patch(':id/moderate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('admin:review:moderate')
  @ApiOperation({ summary: 'Moderate a review (Admin only)' })
  moderateReview(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(ModerateReviewSchema)) dto: ModerateReviewDto,
    @Req() req: any,
  ) {
    return this.reviewService.moderateReview(req.principal!, id, dto, extractMeta(req));
  }

  // Q&A endpoints
  @Get('questions')
  @RequirePermissions('me:read')
  @ApiOperation({ summary: 'Get questions (with filters and pagination)' })
  getQuestions(
    @Query(new ZodValidationPipe(GetQuestionsSchema)) query: GetQuestionsDto,
    @Req() req: any,
  ) {
    return this.questionService.getQuestions(query);
  }

  @Get('questions/:id')
  @RequirePermissions('me:read')
  @ApiOperation({ summary: 'Get question details' })
  getQuestion(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.questionService.getQuestion(id);
  }

  @Post('questions')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Ask a question about a product' })
  createQuestion(
    @Body(new ZodValidationPipe(CreateQuestionSchema)) dto: CreateQuestionDto,
    @Req() req: any,
  ) {
    return this.questionService.createQuestion(req.principal!, dto, extractMeta(req));
  }

  @Post('questions/:id/answer')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Answer a question' })
  answerQuestion(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(AnswerQuestionSchema)) dto: AnswerQuestionDto,
    @Req() req: any,
  ) {
    return this.questionService.answerQuestion(req.principal!, { ...dto, questionId: id }, extractMeta(req));
  }

  @Patch('questions/:id/moderate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('admin:review:moderate')
  @ApiOperation({ summary: 'Moderate a question (Admin only)' })
  moderateQuestion(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(ModerateQuestionSchema)) dto: ModerateQuestionDto,
    @Req() req: any,
  ) {
    return this.questionService.moderateQuestion(req.principal!, id, dto, extractMeta(req));
  }

  @Post('answers/:id/vote')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Vote on an answer (helpful/not helpful)' })
  voteAnswer(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(VoteAnswerSchema)) dto: VoteAnswerDto,
    @Req() req: any,
  ) {
    return this.questionService.voteAnswer(req.principal!, id, dto, extractMeta(req));
  }
}