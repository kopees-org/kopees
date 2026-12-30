-- Sign-in codes sent by email. A code works in the browser that asked for it: that browser keeps a
-- random token in a cookie, `id_hash` is the token's hash, and `code_hash` covers the token and the
-- code together, so neither can be worked out from this table.
-- Rows stay for a day, because the sending limits count them (src/emailSignIn.ts).
CREATE TABLE sign_in_codes (
  id_hash     TEXT PRIMARY KEY,
  code_hash   TEXT NOT NULL,
  email       TEXT NOT NULL,
  -- The inbox the limits count: the address without a +tag.
  inbox       TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  used_at     TEXT
);
CREATE INDEX idx_sign_in_codes_inbox ON sign_in_codes(inbox, created_at);
CREATE INDEX idx_sign_in_codes_created ON sign_in_codes(created_at);
