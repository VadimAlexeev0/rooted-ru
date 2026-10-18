/** The parts of a TanStack Form field its errors need. */
interface ErrorField {
  name: string;
  state: { meta: { errors: readonly unknown[] } };
}

const messagesOf = (field: ErrorField) =>
  field.state.meta.errors.flatMap((issue) => {
    const message = (issue as { message?: unknown } | undefined)?.message;
    return typeof message === "string" ? [message] : [];
  });

/** Ties an input to its errors, so a screen reader reads them with it. */
export function errorProps(field: ErrorField) {
  const invalid = messagesOf(field).length > 0;
  return {
    "aria-describedby": invalid ? `${field.name}-errors` : undefined,
    "aria-invalid": invalid || undefined,
  };
}

/** A field's validation messages, under the input. */
export function FieldErrors({ field }: { field: ErrorField }) {
  const messages = messagesOf(field);
  if (messages.length === 0) {
    return null;
  }
  return (
    <div className="text-forgot space-y-1 text-sm" id={`${field.name}-errors`}>
      {messages.map((message) => (
        <p key={message}>{message}</p>
      ))}
    </div>
  );
}
