import { FileUp } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useContributions, useImportStatement } from "../../hooks/useContributions";
import { useMembers } from "../../hooks/useMembers";
import { ApiError } from "../../lib/api";
import { formatCents } from "../../lib/money";
import { suggestMember, type StatementPayment } from "../../lib/statement";
import { readStatement, StatementError } from "../../lib/statementFile";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { ErrorNote } from "../ui/Feedback";
import { Field, Input, Select } from "../ui/Input";

interface Choice {
  payment: StatementPayment;
  picked: boolean;
  memberId: string;
}

// The server takes this many at once.
const MOST_AT_ONCE = 500;

const count = (n: number, thing: string) => `${n} ${thing}${n === 1 ? "" : "s"}`;

export function StatementImport({ groupId, currency }: { groupId: string; currency: string }) {
  const { data: contributions } = useContributions(groupId);
  const { data: members } = useMembers(groupId);
  const importStatement = useImportStatement(groupId);

  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [imports, setImports] = useState(0);
  const [locked, setLocked] = useState(false);
  const [reading, setReading] = useState(false);
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const active = (members ?? []).filter((member) => member.status === "active");
  const picked = (choices ?? []).filter((choice) => choice.picked);
  const total = picked.reduce((sum, choice) => sum + choice.payment.amount_cents, 0);

  function chooseFile(next: File | null) {
    setFile(next);
    setPassword("");
    setLocked(false);
    setChoices(null);
    setMessage(null);
    setError(null);
  }

  async function handleRead(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setError(null);
    setMessage(null);
    setReading(true);
    try {
      const payments = await readStatement(file, password);
      const known = new Set((contributions ?? []).map((c) => c.mpesa_code));
      const fresh = payments.filter((payment) => !known.has(payment.code));
      setPassword("");
      setLocked(false);
      if (fresh.length === 0) {
        setMessage(
          payments.length === 0
            ? "No money received was found in that statement."
            : `All ${count(payments.length, "payment")} in that statement are already in the ledger.`,
        );
        return;
      }
      setChoices(
        fresh.map((payment) => {
          const member = suggestMember(payment, active);
          return { payment, picked: Boolean(member), memberId: member?.id ?? "" };
        }),
      );
    } catch (err) {
      if (err instanceof StatementError && err.needsPassword) setLocked(true);
      // The password box already explains a locked file. Only a wrong password is an error.
      if (!(err instanceof StatementError && err.needsPassword && !password)) {
        setError(err instanceof StatementError ? err.message : "That file could not be read.");
      }
    } finally {
      setReading(false);
    }
  }

  function change(code: string, next: Partial<Choice>) {
    setChoices(
      (current) =>
        current?.map((choice) => (choice.payment.code === code ? { ...choice, ...next } : choice)) ??
        null,
    );
  }

  async function handleImport() {
    setError(null);
    try {
      const result = await importStatement.mutateAsync(
        picked.map(({ payment, memberId }) => ({ ...payment, group_member_id: memberId || null })),
      );
      const skipped = result.duplicate_count
        ? ` ${count(result.duplicate_count, "payment")} already recorded and skipped.`
        : "";
      setChoices(null);
      setFile(null);
      setImports((n) => n + 1);
      setMessage(`Added ${count(result.imported.length, "payment")} to the ledger.${skipped}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach the server. Try again.");
    }
  }

  return (
    <Card>
      <form onSubmit={handleRead} className="flex flex-col gap-3">
        <Field label="M-PESA statement (PDF or CSV)">
          <Input
            // A new box after each import, because a file input cannot be emptied by its value.
            key={imports}
            type="file"
            accept=".pdf,.csv,application/pdf,text/csv"
            onChange={(e) => chooseFile(e.target.files?.[0] ?? null)}
          />
        </Field>
        <p className="text-xs text-ink-500">
          The statement is read on this device. Only the payments you tick are saved.
        </p>
        {locked && (
          <Field label="Statement password">
            <Input
              type="password"
              autoComplete="off"
              autoFocus
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <span className="text-xs text-ink-500">
              The code Safaricom sent by SMS. If that fails, try your ID number.
            </span>
          </Field>
        )}
        {!choices && (
          <Button type="submit" disabled={!file || reading}>
            <FileUp size={16} />
            {reading ? "Reading…" : locked ? "Open statement" : "Read statement"}
          </Button>
        )}
      </form>

      {choices && (
        <div className="mt-4 flex flex-col gap-3">
          <p className="text-sm text-ink-600">
            {count(choices.length, "new payment")} found. Tick the ones that belong to this group.
          </p>
          <ul className="max-h-[28rem] divide-y divide-ink-200/60 overflow-y-auto border-y border-ink-200/60">
            {choices.map(({ payment, picked: ticked, memberId }) => (
              <li key={payment.code} className="flex flex-col gap-2 py-3">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-5 shrink-0 accent-chama-600"
                    checked={ticked}
                    onChange={(e) => change(payment.code, { picked: e.target.checked })}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium break-words text-ink-900">
                      {payment.sender_name || payment.details || "Sender not shown"}
                    </span>
                    <span className="block text-xs text-ink-500">
                      {new Date(payment.contributed_at).toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                      {payment.phone && ` · ${payment.phone}`} · {payment.code}
                    </span>
                  </span>
                  <span className="tnum shrink-0 text-sm font-semibold text-ink-900">
                    {formatCents(payment.amount_cents, currency)}
                  </span>
                </label>
                {ticked && (
                  <Select
                    className="ml-8"
                    aria-label={`Member who sent ${payment.code}`}
                    value={memberId}
                    onChange={(e) => change(payment.code, { memberId: e.target.value })}
                  >
                    <option value="">Choose the member later</option>
                    {active.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.full_name}
                      </option>
                    ))}
                  </Select>
                )}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={handleImport}
              disabled={
                picked.length === 0 || picked.length > MOST_AT_ONCE || importStatement.isPending
              }
            >
              {importStatement.isPending
                ? "Adding…"
                : `Add ${count(picked.length, "payment")} · ${formatCents(total, currency)}`}
            </Button>
            <Button variant="ghost" onClick={() => setChoices(null)}>
              Cancel
            </Button>
          </div>
          {picked.length > MOST_AT_ONCE && (
            <p className="text-sm text-ink-600">Add at most {MOST_AT_ONCE} payments at a time.</p>
          )}
        </div>
      )}

      <div role="status" className="text-sm text-ink-600">
        {message && <p className="mt-3">{message}</p>}
      </div>
      {error && (
        <div className="mt-3">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
    </Card>
  );
}
