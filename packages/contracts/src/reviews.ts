import { z } from 'zod';
import { PaiseSchema } from './money.js';

export const REVIEW_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'HIDDEN'] as const;
export const ReviewStatusSchema = z.enum(REVIEW_STATUSES);
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;

export const REVIEW_RATINGS = [1, 2, 3, 4, 5] as const;
export const ReviewRatingSchema = z.enum(REVIEW_RATINGS);
export type ReviewRating = z.infer<typeof ReviewRatingSchema>;

export const CreateReviewSchema = z.object({
  orderItemId: z.string().uuid(),
  rating: ReviewRatingSchema,
  title: z.string().trim().min(5).max(200).optional(),
  content: z.string().trim().min(10).max(5000),
  images: z.array(z.string().url()).max(5).optional(),
  videoUrl: z.string().url().optional(),
});
export type CreateReviewDto = z.infer<typeof CreateReviewSchema>;

export const UpdateReviewSchema = z.object({
  rating: ReviewRatingSchema.optional(),
  title: z.string().trim().min(5).max(200).optional(),
  content: z.string().trim().min(10).max(5000).optional(),
  images: z.array(z.string().url()).max(5).optional(),
  videoUrl: z.string().url().optional(),
});
export type UpdateReviewDto = z.infer<typeof UpdateReviewSchema>;

export const ModerateReviewSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED', 'HIDDEN']),
  reason: z.string().trim().min(5).max(500).optional(),
});
export type ModerateReviewDto = z.infer<typeof ModerateReviewSchema>;

export const CreateQuestionSchema = z.object({
  productId: z.string().uuid(),
  question: z.string().trim().min(5).max(500),
});
export type CreateQuestionDto = z.infer<typeof CreateQuestionSchema>;

export const AnswerQuestionSchema = z.object({
  questionId: z.string().uuid(),
  answer: z.string().trim().min(10).max(2000),
});
export type AnswerQuestionDto = z.infer<typeof AnswerQuestionSchema>;

export const ModerateQuestionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  reason: z.string().trim().min(5).max(500).optional(),
});
export type ModerateQuestionDto = z.infer<typeof ModerateQuestionSchema>;

export const VoteReviewSchema = z.object({
  reviewId: z.string().uuid(),
  helpful: z.boolean(),
});
export type VoteReviewDto = z.infer<typeof VoteReviewSchema>;

export const VoteAnswerSchema = z.object({
  answerId: z.string().uuid(),
  helpful: z.boolean(),
});
export type VoteAnswerDto = z.infer<typeof VoteAnswerSchema>;

export const GetReviewsSchema = z.object({
  productId: z.string().uuid().optional(),
  orderItemId: z.string().uuid().optional(),
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'HIDDEN']).optional(),
  rating: z.number().int().min(1).max(5).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  sort: z.enum(['newest', 'oldest', 'highest_rated', 'lowest_rated', 'most_helpful']).default('newest'),
});
export type GetReviewsDto = z.infer<typeof GetReviewsDto>;

export const GetQuestionsSchema = z.object({
  productId: z.string().uuid().optional(),
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type GetQuestionsDto = z.infer<typeof GetQuestionsDto>;

// Response types
export interface ReviewDto {
  id: string;
  orderItemId: string;
  userId: string;
  userName: string;
  userAvatarUrl: string | null;
  rating: number;
  title: string | null;
  content: string;
  images: string[];
  videoUrl: string | null;
  status: ReviewStatus;
  helpfulCount: number;
  notHelpfulCount: number;
  userVote: boolean | null;
  createdAt: string;
  updatedAt: string;
  moderatedAt: string | null;
  moderatedBy: string | null;
  moderationReason: string | null;
}

export interface QuestionDto {
  id: string;
  productId: string;
  userId: string;
  userName: string;
  question: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  answers: AnswerDto[];
}

export interface AnswerDto {
  id: string;
  questionId: string;
  userId: string;
  userName: string;
  userAvatarUrl: string | null;
  answer: string;
  status: string;
  helpfulCount: number;
  notHelpfulCount: number;
  userVote: boolean | null;
  createdAt: string;
  updatedAt: string;
}