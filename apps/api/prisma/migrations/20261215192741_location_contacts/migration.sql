-- AlterTable
ALTER TABLE "locations" ADD COLUMN     "address" VARCHAR(200),
ADD COLUMN     "phone" VARCHAR(30);

-- A place's code goes into document numbers: capital letters and digits,
-- starting with a letter, at most ten.
ALTER TABLE "locations" ADD CONSTRAINT "locations_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9]{0,9}$');
-- Empty contacts are stored as NULL (the business's own are used then).
ALTER TABLE "locations" ADD CONSTRAINT "locations_phone_not_blank" CHECK ("phone" IS NULL OR btrim("phone") <> '');
ALTER TABLE "locations" ADD CONSTRAINT "locations_address_not_blank" CHECK ("address" IS NULL OR btrim("address") <> '');
