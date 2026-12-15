-- Phase 8 Migration: Reviews, Questions, Answers & Q&A

-- Enums
DO $$ BEGIN
  CREATE TYPE review_status AS ENUM (
    'PENDING',
    'APPROVED',
    'REJECTED',
    'HIDDEN'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE question_status AS ENUM (
    'PENDING',
    'APPROVED',
    'REJECTED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE answer_status AS ENUM (
    'PENDING',
    'APPROVED',
    'REJECTED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Reviews
CREATE TABLE IF NOT EXISTS reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_item_id UUID NOT NULL REFERENCES order_items(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  rating INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
  title TEXT,
  content TEXT NOT NULL,
  images TEXT[],
  video_url TEXT,
  status review_status NOT NULL DEFAULT 'PENDING',
  helpful_count INT NOT NULL DEFAULT 0,
  not_helpful_count INT NOT NULL DEFAULT 0,
  moderated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  moderated_at TIMESTAMPTZ,
  moderation_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (order_item_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews (order_item_id);
CREATE INDEX IF NOT EXISTS idx_reviews_user ON reviews (user_id);
CREATE INDEX IF NOT EXISTS idx_reviews_status ON reviews (status, created_at);
CREATE INDEX IF NOT EXISTS idx_reviews_rating ON reviews (rating, created_at);

-- Review Votes
CREATE TABLE IF NOT EXISTS review_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  helpful BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (review_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_review_votes_review ON review_votes (review_id);
CREATE INDEX IF NOT EXISTS idx_review_votes_user ON review_votes (user_id);

-- Questions
CREATE TABLE IF NOT EXISTS questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  question TEXT NOT NULL,
  status question_status NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_questions_product ON questions (product_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_questions_user ON questions (user_id, status);

-- Answers
CREATE TABLE IF NOT EXISTS answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  answer TEXT NOT NULL,
  status answer_status NOT NULL DEFAULT 'PENDING',
  helpful_count INT NOT NULL DEFAULT 0,
  not_helpful_count INT NOT NULL DEFAULT 0,
  moderated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  moderated_at TIMESTAMPTZ,
  moderation_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_answers_question ON answers (question_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_answers_user ON answers (user_id, status);

-- Answer Votes
CREATE TABLE IF NOT EXISTS answer_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  answer_id UUID NOT NULL REFERENCES answers(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  helpful BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (answer_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_answer_votes_answer ON answer_votes (answer_id);
CREATE INDEX IF NOT EXISTS idx_answer_votes_user ON answer_votes (user_id);

-- Moderation records for reviews
CREATE TABLE IF NOT EXISTS review_moderation_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  moderator_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  from_status review_status NOT NULL,
  to_status review_status NOT NULL,
  decision TEXT NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_review_moderation_review ON review_moderation_records (review_id, created_at DESC);

-- Moderation records for questions
CREATE TABLE IF NOT EXISTS question_moderation_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  moderator_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  from_status question_status NOT NULL,
  to_status question_status NOT NULL,
  decision TEXT NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_question_moderation_question ON question_moderation_records (question_id, created_at DESC);

-- Moderation records for answers
CREATE TABLE IF NOT EXISTS answer_moderation_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  answer_id UUID NOT NULL REFERENCES answers(id) ON DELETE CASCADE,
  moderator_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  from_status answer_status NOT NULL,
  to_status answer_status NOT NULL,
  decision TEXT NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_answer_moderation_answer ON answer_moderation_records (answer_id, created_at DESC);