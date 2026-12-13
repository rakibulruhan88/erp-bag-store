-- What was sold, how it was paid, and cash moved in a drawer are never changed
-- afterwards: a mistake is put right by a new record (a void or a return).
CREATE TRIGGER sale_lines_append_only
  BEFORE UPDATE OR DELETE ON "sale_lines"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

CREATE TRIGGER sale_payments_append_only
  BEFORE UPDATE OR DELETE ON "sale_payments"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

CREATE TRIGGER register_cash_movements_append_only
  BEFORE UPDATE OR DELETE ON "register_cash_movements"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();
