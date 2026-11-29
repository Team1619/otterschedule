#!/bin/sh
# Production start: apply pending migrations, then start the server. Never seeds fake data.
set -e
npx prisma migrate deploy
exec npx next start -H 0.0.0.0 -p 3000
