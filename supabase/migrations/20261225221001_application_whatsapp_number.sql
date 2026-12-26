alter table public.join_applications
  add column if not exists whatsapp_number text;

alter table public.join_applications
  drop constraint if exists join_applications_whatsapp_number_valid;

alter table public.join_applications
  add constraint join_applications_whatsapp_number_valid
  check (
    whatsapp_number is null
    or (
      char_length(whatsapp_number) between 7 and 40
      and btrim(whatsapp_number) <> ''
      and whatsapp_number !~ '[^+0-9(). -]'
    )
  );

comment on column public.join_applications.whatsapp_number is
  'Optional private contact number supplied with a membership application.';
