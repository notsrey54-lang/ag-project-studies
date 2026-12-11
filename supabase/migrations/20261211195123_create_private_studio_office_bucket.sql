insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'studio-office-files', 'studio-office-files', false, 10485760,
  array[
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
)
on conflict (id) do nothing;
