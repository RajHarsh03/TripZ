CREATE TABLE "public_links" (
  "tripId" UUID PRIMARY KEY REFERENCES trips(id) ON DELETE CASCADE ON UPDATE CASCADE,
  token TEXT NOT NULL
);
CREATE UNIQUE INDEX "public_links_token_key" ON "public_links"(token);
