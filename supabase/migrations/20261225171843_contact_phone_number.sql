alter table public.contact_messages
  add column if not exists phone text;

alter table public.contact_messages
  drop constraint if exists contact_messages_phone_valid;

alter table public.contact_messages
  add constraint contact_messages_phone_valid
  check (
    phone is null
    or (
      char_length(phone) between 7 and 40
      and btrim(phone) <> ''
      and phone !~ '[^+0-9(). -]'
    )
  );

comment on column public.contact_messages.phone is
  'Optional callback number supplied with a private contact message.';
