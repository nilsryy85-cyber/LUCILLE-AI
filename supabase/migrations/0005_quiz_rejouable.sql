-- Les questions sont gardées pour refaire un quiz sans crédit.
alter table public.quiz_results add column questions jsonb check (pg_column_size(questions) <= 20000);
