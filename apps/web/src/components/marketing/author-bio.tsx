/** Who wrote the page and why, at the foot of every marketing page. */
export function AuthorBio() {
  return (
    <aside
      aria-labelledby="author"
      className="border-primary/35 grid gap-3 border-l pl-6"
    >
      <h2 className="text-lg font-semibold" id="author">
        About the author
      </h2>
      <p className="max-w-2xl leading-relaxed">
        Vadim Alexeev didn’t learn Russian growing up and is learning it now as
        an adult, to talk with his grandmother in her own language. He built
        Rooted Russian on one conviction: vocabulary is the foundation of any
        language, and it matters more than grammar early on. Get an ending wrong
        and you sound a little funny, but you’re still understood. Without the
        word, there’s nothing to say.
      </p>
      <p className="max-w-2xl leading-relaxed">
        Rooted Russian teaches the words Russians actually use, most common
        first, with correct stress and a clear, natural voice, reviewed on a
        modern spaced repetition schedule. He studies with it every day.
      </p>
    </aside>
  );
}
