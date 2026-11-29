#!/bin/sh
# Apply migrations, seed fake data into an empty database, then start the dev server.
set -e
npx prisma migrate deploy
npx prisma db seed
exec npx next dev -H 0.0.0.0 -p 3000
