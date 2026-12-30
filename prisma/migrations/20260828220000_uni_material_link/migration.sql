-- Uni-Portal: archive rows that are LINKS rather than files.
--
-- The Lernmaterial archive mixes real files (datei_laden.cfm?DID=…) with link
-- entries (public/sprung.cfm?…&DID=…&sprung=<url>). The first parser only knew
-- the former, which silently dropped 4 entries and made the folder
-- "11.02 International Office" disappear entirely. Link rows now come through
-- with fileType "LINK" and their target here; NULL when the row is a real file
-- (or when the portal's own target is prose rather than a URL).
ALTER TABLE "UniMaterial" ADD COLUMN "linkUrl" TEXT;
