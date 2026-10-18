import { isPracticeMode } from "@rooted-ru/client/practice/modes";
import type { PracticeMode } from "@rooted-ru/client/practice/modes";
import { usePracticeRound } from "@rooted-ru/client/practice/use-practice-round";
import * as Haptics from "expo-haptics";
import { Redirect, useLocalSearchParams } from "expo-router";

import { MatchGame } from "@/components/practice/match-game";
import {
  PracticeFrame,
  RoundNotice,
} from "@/components/practice/practice-shell";
import { QuizGame } from "@/components/practice/quiz-game";
import { analytics } from "@/lib/analytics";
import { client } from "@/utils/orpc";

function Round({ mode }: { mode: PracticeMode }) {
  const { again, deal, finish, load, round } = usePracticeRound({
    client,
    mode,
    onFinished: (summary) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      analytics.track("practice_round_finished", summary);
    },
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

/** One practice game, full screen (docs/practice-modes.md). */
export default function PracticeRoute() {
  const { mode } = useLocalSearchParams<{ mode: string }>();
  if (!isPracticeMode(mode ?? "")) {
    return <Redirect href="/practice" />;
  }
  return <Round key={mode} mode={mode as PracticeMode} />;
}
