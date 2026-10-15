/** Better Auth names every guest "Anonymous"; that isn't a name to show. */
const PLACEHOLDER = "Anonymous";

/** The learner's own name, or null when they haven't given one. */
export function displayName(user: { name?: string | null }) {
  const name = user.name?.trim();
  return name && name !== PLACEHOLDER ? name : null;
}
