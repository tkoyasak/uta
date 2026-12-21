select body, saved_at as savedAt from entry_versions where date = :date order by id desc limit 1
