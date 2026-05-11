CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.unschedule(jobid)
FROM cron.job
WHERE jobname IN ('channelhub-queue-worker', 'channelhub-evolution-poll');

SELECT cron.schedule(
  'channelhub-evolution-poll',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://kyoizuvgbqqazuaqovqf.supabase.co/functions/v1/evolution-poll',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := '{}'::jsonb
  );
  $$
);

SELECT cron.schedule(
  'channelhub-queue-worker',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://kyoizuvgbqqazuaqovqf.supabase.co/functions/v1/queue-worker',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := '{}'::jsonb
  );
  $$
);