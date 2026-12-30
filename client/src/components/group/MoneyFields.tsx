import { today } from "../../lib/dates";
import { METHOD_NAME } from "../../lib/types";
import { Field, Input, Select } from "../ui/Input";

/** Day, method and M-PESA code. The same three questions for a payout and a repayment. */
export function MoneyFields() {
  return (
    <>
      <Field label="Day">
        <Input type="date" name="paid_on" required max={today()} defaultValue={today()} />
      </Field>
      <Field label="Method">
        <Select name="method" defaultValue="mpesa">
          {Object.entries(METHOD_NAME).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="M-PESA code, if any">
        <Input name="mpesa_code" maxLength={20} autoComplete="off" autoCapitalize="characters" />
      </Field>
    </>
  );
}
