const SCREENS = [
  {
    alt: "Today screen: a round in progress with сын, оте́ц, ма́ма and жена́, their stressed vowels in rust.",
    caption: "Today: the round’s words, stress marked",
    src: "/screens/today.webp",
  },
  {
    alt: "A new word card for сын (son), with its transliteration, part of speech, an example sentence and the buttons Learn it and I know this.",
    caption: "A new word, with an example and audio",
    src: "/screens/new-word.webp",
  },
  {
    alt: "The word page for вы́ход (exit), with stress marked, IPA, Listen and Slowly buttons, seven meanings and stress-marked examples.",
    caption: "Every word: stress, meanings, examples",
    src: "/screens/word.webp",
  },
] as const;

/** Real screens from the app, at phone size. Swipes sideways on phones. */
export function AppScreens() {
  return (
    <div className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
      {SCREENS.map((screen) => (
        <figure
          className="grid w-[62vw] max-w-[15rem] shrink-0 snap-center gap-2 sm:w-auto sm:max-w-none"
          key={screen.src}
        >
          <img
            alt={screen.alt}
            className="border-border w-full rounded-[1.5rem] border"
            decoding="async"
            height={1688}
            loading="lazy"
            src={screen.src}
            width={780}
          />
          <figcaption className="text-muted-foreground text-sm">
            {screen.caption}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
