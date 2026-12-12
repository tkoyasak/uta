select date, body from entries where instr(body, :query) > 0 order by date desc limit 20
