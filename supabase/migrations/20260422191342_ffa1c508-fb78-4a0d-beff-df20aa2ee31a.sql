
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'channelhub-queue-worker',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://nskpveerajjeyafcxobq.supabase.co/functions/v1/queue-worker',
    headers := jsonb_build_object('Content-Type', 'application/json')
  );
  $$
);
