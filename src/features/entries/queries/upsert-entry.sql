insert into entries (date, body, created_at, updated_at)
values (:date, :body, :createdAt, :updatedAt)
on conflict (date) do update set body = excluded.body, updated_at = excluded.updated_at
