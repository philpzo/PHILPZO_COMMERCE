-- Phase 8 Down Migration: Reviews, Questions, Answers & Q&A

-- Moderation records for answers
DROP TABLE IF EXISTS answer_moderation_records CASCADE;

-- Moderation records for questions
DROP TABLE IF EXISTS question_moderation_records CASCADE;

-- Moderation records for reviews
DROP TABLE IF EXISTS review_moderation_records CASCADE;

-- Answer Votes
DROP TABLE IF EXISTS answer_votes CASCADE;

-- Answers
DROP TABLE IF EXISTS answers CASCADE;

-- Questions
DROP TABLE IF EXISTS questions CASCADE;

-- Review Votes
DROP TABLE IF EXISTS review_votes CASCADE;

-- Reviews
DROP TABLE IF EXISTS reviews CASCADE;

-- Enums (only if no other tables depend on them)
DO $$ BEGIN
  DROP TYPE IF EXISTS answer_status;
EXCEPTION WHEN undefined_object THEN null; END $$;

DO $$ BEGIN
  DROP TYPE IF EXISTS question_status;
EXCEPTION WHEN undefined_object THEN null; END $$;

DO $$ BEGIN
  DROP TYPE IF EXISTS review_status;
EXCEPTION WHEN undefined_object THEN null; END $$;
