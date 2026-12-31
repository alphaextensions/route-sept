-- What the learner leaves out of their plan when the time is short, and when each phrase was last answered.

-- Ids of modules of the course, whose lessons come after everything else. Only the server writes it, and it knows the ids.
alter table public.profiles add column left_out text[] not null default '{}' check (cardinality(left_out) <= 40);

-- Null: never answered. `updated_at` doesn't tell, because a phrase that joins the review sets it too. The daily page counts
-- what was reviewed today with it. The primary key starts with the user, and a learner has some hundred phrases.
alter table public.review_cards add column answered_at timestamptz;
