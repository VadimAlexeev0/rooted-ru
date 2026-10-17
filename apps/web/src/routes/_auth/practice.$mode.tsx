import { isPracticeMode } from "@rooted-ru/client/practice/modes";
import type { PracticeMode } from "@rooted-ru/client/practice/modes";
import { usePracticeRound } from "@rooted-ru/client/practice/use-practice-round";
import { createFileRoute, notFound } from "@tanstack/react-router";

import { MatchGame } from "@/components/practice/match-game";
import {
  PracticeFrame,
  RoundNotice,
} from "@/components/practice/practice-shell";
import { QuizGame } from "@/components/practice/quiz-game";
import { analytics } from "@/lib/analytics";
import { client } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/practice/$mode")({
  beforeLoad: ({ params }) => {
    if (!isPracticeMode(params.mode)) {
      throw notFound();
    }
  },
  component: PracticeScreen,
});

function PracticeScreen() {
  const { mode } = Route.useParams();
  // Checked in beforeLoad.
  return <Round key={mode} mode={mode as PracticeMode} />;
}

function Round({ mode }: { mode: PracticeMode }) {
  const { again, deal, finish, load, round } = usePracticeRound({
    client,
    mode,
    onFinished: (summary) =>
      analytics().track("practice_round_finished", summary),
  });
  if (load !== "ready" || !round) {
    return (
      <PracticeFrame done={0} total={1}>
        <RoundNotice again={again} load={load} mode={mode} />
      </PracticeFrame>
    );
  }
  if (round.kind === "match") {
    return (
      <MatchGame
        again={again}
        boards={round.boards}
        finish={finish}
        key={deal}
        mode={mode}
      />
    );
  }
  return (
    <QuizGame
      again={again}
      finish={finish}
      key={deal}
      mode={mode}
      questions={round.questions}
    />
  );
}
