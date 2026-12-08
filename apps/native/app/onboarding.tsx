import { displayName } from "@rooted-ru/client/account/name";
import { formatHour } from "@rooted-ru/client/account/reminders";
import { MOTIVATION, MOTIVATIONS, projectedWords } from "@rooted-ru/content";
import type { Motivation } from "@rooted-ru/content";
import { router } from "expo-router";
import { cn, Switch, useToast } from "heroui-native";
import {
  Briefcase,
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Clock,
  Heart,
  Home,
  Moon,
  Plane,
  Sparkles,
  Sprout,
  Sun,
  Sunrise,
  Sunset,
  Target,
  Utensils,
} from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  BackHandler,
  Linking,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInLeft,
  FadeInRight,
  useAnimatedStyle,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Stop,
} from "react-native-svg";
import { useCSSVariable } from "uniwind";

import { HoldToCommit } from "@/components/onboarding/hold-to-commit";
import { Paywall } from "@/components/premium/paywall";
import { Stressed } from "@/components/stressed";
import { BigButton } from "@/components/ui/big-button";
import { Icon } from "@/components/ui/icon";
import { IconButton } from "@/components/ui/icon-button";
import { analytics } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { haptic } from "@/lib/haptics";
import { setOnboardingActive } from "@/lib/onboarding-session";
import {
  REMINDER_PRESETS,
  remindersSupported,
  scheduleReminder,
} from "@/lib/reminders";
import type { ReminderTime } from "@/lib/reminders";
import { startRound } from "@/lib/round";
import { ENV } from "@/src/env";
import { client, orpc, queryClient, timeZone } from "@/utils/orpc";

type Cyrillic = "yes" | "little" | "no";
type StartingPoint = "none" | "basics" | "conversational";

const STEPS = [
  "name",
  "motivation",
  "cyrillic",
  "level",
  "time",
  "plan",
  "pledge",
  "reminder",
  "account",
  "premium",
  "build",
] as const;
type Step = (typeof STEPS)[number];
/** Steps under the progress bar; the paywall and the build stand alone. */
const QUESTIONS = STEPS.indexOf("premium");
const PLEDGE_DAYS = 7;
const PLAN_DAYS = 30;

const MOTIVATION_ICONS: Record<Motivation, LucideIcon> = {
  culture: Clapperboard,
  curious: Sparkles,
  family: Home,
  partner: Heart,
  travel: Plane,
  work: Briefcase,
};

interface Answers {
  name: string;
  motivation: Motivation | null;
  cyrillic: Cyrillic | null;
  starting: StartingPoint | null;
  rounds: number;
  pledged: boolean;
  reminder: ReminderTime | null;
  /** The learner typed a name, rather than keeping the account's. */
  nameEdited: boolean;
  /** Also a reminder email, at the reminder's hour (18:00 without one). */
  emailReminder: boolean;
  /** Skipped the questions: keep the defaults. */
  skipped: boolean;
  /** The new account's sign-in, held only until it's created. */
  email: string;
  password: string;
}

const emailHour = (answers: Answers) => answers.reminder?.hour ?? 18;

interface Choice<T extends string | number> {
  value: T;
  label: string;
  hint?: string;
  icon?: LucideIcon;
}

/**
 * Big tappable rows. Rows that move on by themselves after a beat end in a
 * chevron, so a tap reads as "go"; rows confirmed by a Continue button end
 * in a radio.
 */
function Choices<T extends string | number>({
  advances = true,
  legend,
  onPick,
  options,
  value,
}: {
  advances?: boolean;
  legend: string;
  options: readonly Choice<T>[];
  value: T | null;
  onPick: (value: T) => void;
}) {
  return (
    <View
      accessibilityLabel={legend}
      accessibilityRole="radiogroup"
      className="gap-2.5"
    >
      {options.map((option, index) => {
        const checked = value === option.value;
        return (
          <Animated.View
            entering={FadeInDown.delay(60 + index * 35).duration(320)}
            key={String(option.value)}
          >
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              className={cn(
                "bg-card min-h-[60px] flex-row items-center gap-3.5 rounded-[18px] border-2 px-4 py-3 active:scale-[0.985]",
                checked ? "border-primary" : "border-transparent"
              )}
              onPress={() => {
                haptic.select();
                onPick(option.value);
              }}
            >
              {option.icon ? (
                <View
                  className={cn(
                    "size-9 items-center justify-center rounded-full",
                    checked ? "bg-primary" : "bg-foreground/6"
                  )}
                >
                  <Icon
                    colorClassName={
                      checked
                        ? "accent-primary-foreground"
                        : "accent-foreground"
                    }
                    icon={option.icon}
                    size={18}
                  />
                </View>
              ) : null}
              <View className="flex-1 gap-0.5">
                <Text className="text-foreground font-sans-semibold text-[17px]">
                  {option.label}
                </Text>
                {option.hint ? (
                  <Text className="text-muted-foreground font-sans text-[14px]">
                    {option.hint}
                  </Text>
                ) : null}
              </View>
              {advances ? (
                <Icon
                  colorClassName={
                    checked ? "accent-primary" : "accent-muted-foreground"
                  }
                  icon={checked ? Check : ChevronRight}
                  size={20}
                />
              ) : (
                <View
                  className={cn(
                    "size-[22px] items-center justify-center rounded-full border-2",
                    checked ? "border-primary" : "border-foreground/15"
                  )}
                >
                  {checked ? (
                    <View className="bg-primary size-3 rounded-full" />
                  ) : null}
                </View>
              )}
            </Pressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

function Heading({ hint, title }: { title: string; hint?: string }) {
  return (
    <View className="gap-2">
      <Text
        accessibilityRole="header"
        className="text-foreground font-headword-semibold text-[30px] leading-[42px] tracking-[-0.3px]"
      >
        {title}
      </Text>
      {hint ? (
        <Text className="text-muted-foreground font-sans text-[16px] leading-[23px]">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/** The plan's 30-day line: rises fast at first, then steadily. */
function Projection() {
  const [primary, track] = useCSSVariable(["--accent", "--border"]);
  const stroke = typeof primary === "string" ? primary : "#1F5A42";
  const W = 300;
  const H = 96;
  return (
    <View className="gap-2">
      <Svg height={H} viewBox={`0 0 ${W} ${H}`} width="100%">
        <Defs>
          <LinearGradient id="fill" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor={stroke} stopOpacity={0.22} />
            <Stop offset="1" stopColor={stroke} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Path
          d={`M2 ${H - 4} C 70 ${H - 30}, 150 40, ${W - 8} 10 L ${W - 8} ${H} L 2 ${H} Z`}
          fill="url(#fill)"
        />
        <Path
          d={`M2 ${H - 4} C 70 ${H - 30}, 150 40, ${W - 8} 10`}
          fill="none"
          stroke={stroke}
          strokeLinecap="round"
          strokeWidth={3}
        />
        <Path
          d={`M2 ${H - 0.5} L ${W} ${H - 0.5}`}
          stroke={typeof track === "string" ? track : "#DDE2D7"}
          strokeWidth={1}
        />
        <Circle cx={W - 8} cy={10} fill={stroke} r={5} />
      </Svg>
      <View className="flex-row justify-between">
        <Text className="text-muted-foreground font-sans text-[12px]">
          Today
        </Text>
        <Text className="text-muted-foreground font-sans text-[12px]">
          Day {PLAN_DAYS}
        </Text>
      </View>
    </View>
  );
}

function PlanLine({ icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <View className="flex-row items-center gap-3">
      <View className="bg-primary/12 size-8 items-center justify-center rounded-full">
        <Icon colorClassName="accent-primary" icon={icon} size={16} />
      </View>
      <Text className="text-foreground flex-1 font-sans text-[16px] leading-[22px]">
        {text}
      </Text>
    </View>
  );
}

const REMINDER_ICONS = [Sunrise, Utensils, Sunset, Moon] as const;

type Built =
  | { status: "working" }
  | { status: "failed" }
  | {
      status: "ready";
      words: number;
      minutes: number;
      preview: { lemma: string }[];
    };

/**
 * Saves the answers to the learner's new account and fetches the first
 * round's deck. Only the account step touches the server before this.
 */
async function finish(answers: Answers): Promise<Built> {
  const { data } = await authClient.getSession();
  if (!data) {
    return { status: "failed" };
  }
  const name = answers.name.trim();
  if (name) {
    await authClient.updateUser({ name }).catch(() => null);
  }
  const zone = timeZone();
  const profile = answers.skipped
    ? await client.profile.skipOnboarding({ timeZone: zone })
    : await client.profile.onboard({
        commitDays: answers.pledged ? PLEDGE_DAYS : undefined,
        cyrillic: answers.cyrillic ?? "yes",
        dailyGoal: answers.rounds,
        motivation: answers.motivation ?? undefined,
        ...(answers.emailReminder
          ? { emailReminders: true, reminderHour: emailHour(answers) }
          : {}),
        startingPoint: answers.starting ?? "none",
        timeZone: zone,
      });
  // Cache the profile first, so Today never mistakes the learner for new.
  queryClient.setQueryData(orpc.profile.get.queryKey(), profile);
  const today = await queryClient.fetchQuery(
    orpc.study.today.queryOptions({ input: { timeZone: zone } })
  );
  if (answers.skipped) {
    analytics.track("onboarding_skipped");
  } else {
    analytics.track("onboarding_completed", {
      cyrillic: answers.cyrillic ?? "yes",
      daily_goal: answers.rounds,
      motivation: answers.motivation,
      pledged: answers.pledged,
      reminder: answers.reminder !== null || answers.emailReminder,
      starting_point: answers.starting ?? "none",
    });
  }
  const { next } = today;
  return {
    minutes: next?.estimatedMinutes ?? 5,
    preview: next?.deck.preview ?? [],
    status: "ready",
    words: next?.deck.words ?? 0,
  };
}

/** The deck appearing: first-round headwords dealt in one by one. */
function FirstDeck({ built }: { built: Extract<Built, { status: "ready" }> }) {
  const shown = built.preview.slice(0, 5);
  return (
    <Animated.View
      className="bg-card gap-4 rounded-[24px] p-5"
      entering={FadeInDown.duration(380)}
      style={{ boxShadow: "0 8px 24px rgba(28,33,29,0.08)" }}
    >
      <View className="flex-row items-baseline justify-between">
        <Text className="text-foreground font-sans-semibold text-[17px]">
          First round
        </Text>
        <Text className="text-muted-foreground font-sans text-[15px]">
          {built.words} words · {built.minutes} min
        </Text>
      </View>
      <View className="flex-row flex-wrap items-baseline gap-x-4">
        {shown.map((item, index) => (
          // Fading by position sits on an inner view: the entering
          // animation owns the outer one's opacity.
          <Animated.View
            entering={FadeInDown.delay(220 + index * 140)
              .springify()
              .damping(15)}
            key={item.lemma}
          >
            <View style={{ opacity: 1 - index * 0.13 }}>
              <Stressed
                className="font-headword text-[30px] leading-[42px]"
                text={item.lemma}
              />
            </View>
          </Animated.View>
        ))}
        {built.words > shown.length ? (
          <Animated.Text
            className="text-muted-foreground font-sans-medium text-[17px]"
            entering={FadeIn.delay(220 + shown.length * 140)}
          >
            +{built.words - shown.length} more
          </Animated.Text>
        ) : null}
      </View>
    </Animated.View>
  );
}

/** What each step gets: the answers so far and ways to change them. */
interface StepProps {
  answers: Answers;
  name: string;
  update: (patch: Partial<Answers>) => void;
  /** Records a pick and moves on after a beat, so the choice is seen. */
  pick: (patch: Partial<Answers>) => void;
  next: () => void;
  later: (run: () => void, ms: number) => void;
}

interface StepView {
  body: ReactNode;
  footer?: ReactNode;
}

function nameStep({ answers, name, next, update }: StepProps): StepView {
  return {
    body: (
      <>
        <Heading
          hint="So your plan feels like yours."
          title="What should we call you?"
        />
        <TextInput
          accessibilityLabel="Your first name"
          autoCapitalize="words"
          autoComplete="given-name"
          autoFocus
          className="bg-card text-foreground h-[60px] rounded-[18px] px-5 font-sans text-[20px]"
          maxLength={40}
          onChangeText={(value) => update({ name: value, nameEdited: true })}
          onSubmitEditing={() => name && next()}
          placeholder="Your first name"
          placeholderTextColorClassName="accent-muted-foreground"
          returnKeyType="next"
          textContentType="givenName"
          value={answers.name}
        />
      </>
    ),
    footer: <BigButton isDisabled={!name} label="Continue" onPress={next} />,
  };
}

function motivationStep({ answers, name, pick }: StepProps): StepView {
  return {
    body: (
      <>
        <Heading
          hint="We’ll pick your first words to match."
          title={name ? `Why Russian, ${name}?` : "Why Russian?"}
        />
        <Choices
          legend="Why Russian?"
          onPick={(value) => pick({ motivation: value })}
          options={MOTIVATIONS.map((value) => ({
            icon: MOTIVATION_ICONS[value],
            label: MOTIVATION[value].label,
            value,
          }))}
          value={answers.motivation}
        />
      </>
    ),
  };
}

function cyrillicStep({ answers, pick }: StepProps): StepView {
  return {
    body: (
      <>
        <Heading
          hint="Russian is written in Cyrillic."
          title="Can you read this?"
        />
        {/* A word to try, so the answer comes from reading, not guessing. */}
        <Animated.View
          className="items-center py-4"
          entering={FadeIn.delay(120).duration(400)}
        >
          <Stressed
            className="font-headword-regular text-foreground text-[60px] leading-[76px]"
            text="приве́т"
          />
        </Animated.View>
        <Choices
          legend="Can you read Cyrillic?"
          onPick={(value) => pick({ cyrillic: value })}
          options={[
            { label: "Yes", value: "yes" },
            { label: "A little", value: "little" },
            {
              hint: "We’ll start with the alphabet. It takes about ten minutes.",
              label: "Not yet",
              value: "no",
            },
          ]}
          value={answers.cyrillic}
        />
      </>
    ),
  };
}

function levelStep({ answers, pick }: StepProps): StepView {
  return {
    body: (
      <>
        <Heading
          hint="A rough guess is fine. Your first rounds fine-tune it."
          title="How much Russian do you know?"
        />
        <Choices
          legend="How much Russian do you know?"
          onPick={(value) => pick({ starting: value })}
          options={[
            {
              hint: "Starting from the very first words",
              label: "None yet",
              value: "none",
            },
            {
              hint: "Greetings, numbers, a few phrases",
              label: "Some basics",
              value: "basics",
            },
            {
              hint: "I get by in everyday talk",
              label: "I can hold a conversation",
              value: "conversational",
            },
          ]}
          value={answers.starting}
        />
      </>
    ),
  };
}

function timeStep({ answers, pick }: StepProps): StepView {
  return {
    body: (
      <>
        <Heading
          hint="Short and daily beats long and rare. You can change it later."
          title="How much time a day?"
        />
        <Choices
          legend="How much time a day?"
          onPick={(value) => pick({ rounds: value })}
          options={[
            { hint: "1 round a day", icon: Sun, label: "5 minutes", value: 1 },
            {
              hint: "2 rounds a day",
              icon: Clock,
              label: "10 minutes",
              value: 2,
            },
            {
              hint: "3 rounds a day",
              icon: Target,
              label: "15 minutes",
              value: 3,
            },
          ]}
          value={answers.rounds}
        />
      </>
    ),
  };
}

function planStep({ answers, name, next }: StepProps): StepView {
  const motivation = answers.motivation ? MOTIVATION[answers.motivation] : null;
  const words = projectedWords(answers.rounds, PLAN_DAYS);
  const firstWords =
    answers.cyrillic === "no"
      ? "Start with the alphabet, then your first words"
      : `First words from ${motivation?.starterSetTitle ?? "the most common Russian"}`;
  return {
    body: (
      <>
        <Heading
          title={name ? `${name}, here’s your plan` : "Here’s your plan"}
        />
        <Animated.View
          className="bg-card gap-5 rounded-[24px] p-5"
          entering={FadeInDown.delay(80).duration(360)}
        >
          <View className="gap-3.5">
            <PlanLine
              icon={Target}
              text={motivation?.goal ?? "Build a Russian vocabulary"}
            />
            <PlanLine
              icon={Clock}
              text={`${answers.rounds} ${answers.rounds === 1 ? "round" : "rounds"} a day, about ${answers.rounds * 5} minutes`}
            />
            <PlanLine icon={Sprout} text={firstWords} />
          </View>
          <View className="bg-border h-px" />
          <View className="gap-1">
            <Text className="text-muted-foreground font-sans-semibold text-[13px]">
              In {PLAN_DAYS} days
            </Text>
            <Text className="text-foreground font-headword-semibold text-[34px] leading-[48px]">
              about {words} words
            </Text>
          </View>
          <Projection />
        </Animated.View>
      </>
    ),
    footer: <BigButton label="Continue" onPress={next} />,
  };
}

function PledgeRing({ onCommit }: { onCommit: () => void }) {
  const [primary, track] = useCSSVariable(["--accent", "--border"]);
  return (
    <HoldToCommit
      colors={{
        fill: typeof primary === "string" ? primary : "#1F5A42",
        track: typeof track === "string" ? track : "#DDE2D7",
      }}
      label={`Commit to ${PLEDGE_DAYS} days`}
      onCommit={onCommit}
    />
  );
}

function pledgeStep({ answers, later, next, update }: StepProps): StepView {
  return {
    body: (
      <>
        <Heading
          hint="Words stick when you meet them a little every day. Make a promise to yourself."
          title={`Commit to ${PLEDGE_DAYS} days`}
        />
        <View className="items-center gap-4 pt-6">
          <PledgeRing
            onCommit={() => {
              update({ pledged: true });
              later(next, 900);
            }}
          />
          <Text className="text-muted-foreground text-center font-sans text-[15px]">
            {answers.pledged
              ? "Day 1 starts today."
              : "Hold until all seven days fill"}
          </Text>
        </View>
      </>
    ),
    footer: answers.pledged ? null : (
      <Pressable
        accessibilityRole="button"
        className="items-center py-3"
        onPress={next}
      >
        <Text className="text-muted-foreground font-sans-medium text-[15px]">
          Not now
        </Text>
      </Pressable>
    ),
  };
}

const reminderIndex = (time: ReminderTime | null) =>
  time
    ? REMINDER_PRESETS.findIndex(
        (preset) =>
          preset.time.hour === time.hour && preset.time.minute === time.minute
      )
    : -1;

/** Schedules the chosen reminder, then moves on whatever the answer. */
function ReminderContinue({ answers, name, next, update }: StepProps) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const onPress = async () => {
    if (answers.reminder) {
      setBusy(true);
      const on = await scheduleReminder(answers.reminder, name || undefined);
      setBusy(false);
      if (!on) {
        update({ reminder: null });
      }
      // Declined, rather than not possible here: say where to change it.
      if (!on && remindersSupported) {
        toast.show({
          description: "You can turn them on in Settings.",
          label: "Reminders are off",
        });
      }
    }
    next();
  };
  return <BigButton isLoading={busy} label="Continue" onPress={onPress} />;
}

/** The opt-in email, for days the notification goes unseen. */
function EmailToo({ answers, update }: StepProps) {
  const on = answers.emailReminder;
  const label = "Email me too";
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      className="bg-card min-h-[60px] flex-row items-center gap-3.5 rounded-[18px] px-4 py-3"
      onPress={() => update({ emailReminder: !on })}
    >
      <View className="flex-1 gap-0.5">
        <Text className="text-foreground font-sans-semibold text-[17px]">
          {label}
        </Text>
        <Text className="text-muted-foreground font-sans text-sm">
          At {formatHour(emailHour(answers))} on days you haven’t studied
        </Text>
      </View>
      <Switch
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        isSelected={on}
        onSelectedChange={(emailReminder) => update({ emailReminder })}
      />
    </Pressable>
  );
}

function reminderStep(props: StepProps): StepView {
  const { answers, update } = props;
  return {
    body: (
      <>
        <Heading
          hint="One quiet nudge a day, at a time that suits you."
          title="When should we remind you?"
        />
        <Choices
          advances={false}
          legend="Reminder time"
          onPick={(value) =>
            update({ reminder: REMINDER_PRESETS[value]?.time ?? null })
          }
          options={[
            ...REMINDER_PRESETS.map((preset, at) => ({
              hint: preset.hint,
              icon: REMINDER_ICONS[at],
              label: preset.label,
              value: at,
            })),
            { label: "No reminders", value: -1 },
          ]}
          value={reminderIndex(answers.reminder)}
        />
        <EmailToo {...props} />
      </>
    ),
    footer: <ReminderContinue {...props} />,
  };
}

const MIN_PASSWORD = 8;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

/** Creates the account, signed in at once; the questions so far ride along. */
function AccountContinue({ answers, name, next, update }: StepProps) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const email = answers.email.trim();
  const ready = EMAIL.test(email) && answers.password.length >= MIN_PASSWORD;
  const onPress = async () => {
    setBusy(true);
    const { error } = await authClient.signUp.email({
      // The emailed confirmation link opens the website.
      callbackURL: `${ENV.EXPO_PUBLIC_SITE_URL}/today`,
      email,
      name: name || email.split("@")[0] || "Learner",
      password: answers.password,
    });
    setBusy(false);
    if (error) {
      toast.show({
        label: error.message || "Couldn’t create your account",
        variant: "danger",
      });
      return;
    }
    update({ password: "" });
    analytics.track("account_created", { from: "onboarding" });
    next();
  };
  return (
    <View className="gap-3">
      <BigButton
        isDisabled={!ready}
        isLoading={busy}
        label="Create account"
        onPress={onPress}
      />
      <Text className="text-muted-foreground text-center font-sans text-[13px] leading-[18px]">
        By creating an account you agree to the{" "}
        <Text
          accessibilityRole="link"
          className="text-primary font-sans-medium"
          onPress={() => Linking.openURL(`${ENV.EXPO_PUBLIC_SITE_URL}/terms`)}
        >
          Terms
        </Text>{" "}
        and{" "}
        <Text
          accessibilityRole="link"
          className="text-primary font-sans-medium"
          onPress={() => Linking.openURL(`${ENV.EXPO_PUBLIC_SITE_URL}/privacy`)}
        >
          Privacy policy
        </Text>
        .
      </Text>
    </View>
  );
}

const FIELD =
  "bg-card text-foreground h-[60px] rounded-[18px] px-5 font-sans text-[18px]";

function accountStep(props: StepProps): StepView {
  const { answers, name, update } = props;
  return {
    body: (
      <>
        <Heading
          hint="Your words and your plan, kept on every device and on the web."
          title={name ? `Save your plan, ${name}` : "Save your plan"}
        />
        <View className="gap-3">
          <TextInput
            accessibilityLabel="Email"
            autoCapitalize="none"
            autoComplete="email"
            className={FIELD}
            inputMode="email"
            keyboardType="email-address"
            onChangeText={(value) => update({ email: value })}
            placeholder="Email"
            placeholderTextColorClassName="accent-muted-foreground"
            returnKeyType="next"
            textContentType="emailAddress"
            value={answers.email}
          />
          <TextInput
            accessibilityLabel="Password"
            autoComplete="new-password"
            className={FIELD}
            onChangeText={(value) => update({ password: value })}
            placeholder="Password, at least 8 characters"
            placeholderTextColorClassName="accent-muted-foreground"
            secureTextEntry
            textContentType="newPassword"
            value={answers.password}
          />
        </View>
        <Pressable
          accessibilityRole="link"
          className="self-start py-1"
          onPress={() => router.push("/login")}
        >
          <Text className="text-primary font-sans-medium text-[15px]">
            I already have an account
          </Text>
        </Pressable>
      </>
    ),
    footer: <AccountContinue {...props} />,
  };
}

const QUESTION_VIEWS: Record<
  Exclude<Step, "premium" | "build">,
  (props: StepProps) => StepView
> = {
  account: accountStep,
  cyrillic: cyrillicStep,
  level: levelStep,
  motivation: motivationStep,
  name: nameStep,
  plan: planStep,
  pledge: pledgeStep,
  reminder: reminderStep,
  time: timeStep,
};

/** Replaces onboarding with Today, then opens the first round over it. */
function startFirstRound(alphabetFirst: boolean) {
  haptic.tap();
  router.replace("/today");
  // Welcome can drop out of history now that Today is on screen.
  setTimeout(() => setOnboardingActive(false), 600);
  if (alphabetFirst) {
    router.push({ params: { first: "1" }, pathname: "/alphabet" });
    return;
  }
  startRound();
}

/** The last step: builds the learner and their first round, then starts it. */
function buildStep(
  answers: Answers,
  built: Built,
  retry: () => Promise<void>
): StepView {
  const name = answers.name.trim();
  if (built.status === "ready") {
    return {
      body: (
        <>
          <Heading
            hint={
              answers.pledged
                ? `Day 1 of ${PLEDGE_DAYS}. Let’s begin.`
                : "Let’s begin."
            }
            title={
              name
                ? `${name}, your first round is ready`
                : "Your first round is ready"
            }
          />
          {built.preview.length > 0 ? <FirstDeck built={built} /> : null}
        </>
      ),
      footer: (
        <Animated.View entering={FadeIn.delay(700)}>
          <BigButton
            label={
              answers.cyrillic === "no"
                ? "Start with the alphabet"
                : "Start round"
            }
            onPress={() => startFirstRound(answers.cyrillic === "no")}
          />
        </Animated.View>
      ),
    };
  }
  return {
    body: (
      <View className="flex-1 justify-center gap-5 pt-24">
        {built.status === "failed" ? (
          <>
            <Heading
              hint="Check your connection and try again."
              title="Couldn’t build your round"
            />
            <BigButton label="Try again" onPress={retry} variant="secondary" />
          </>
        ) : (
          <Animated.Text
            className="text-muted-foreground font-sans-medium text-center text-[17px]"
            entering={FadeIn.duration(300)}
          >
            Building your first round…
          </Animated.Text>
        )}
      </View>
    ),
  };
}

const EMPTY: Answers = {
  cyrillic: null,
  email: "",
  emailReminder: false,
  motivation: null,
  name: "",
  nameEdited: false,
  password: "",
  pledged: false,
  // Evening is when most people have a spare five minutes.
  reminder: REMINDER_PRESETS[2]?.time ?? null,
  rounds: 1,
  skipped: false,
  starting: null,
};

/** The step index, its direction of travel, and a timer for delayed moves. */
function useSteps() {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);
  const later = useCallback(
    (run: () => void, ms: number) => {
      cancel();
      timer.current = setTimeout(run, ms);
    },
    [cancel]
  );
  const go = useCallback(
    (to: Step) => {
      cancel();
      const target = STEPS.indexOf(to);
      setDirection(target >= index ? 1 : -1);
      setIndex(target);
    },
    [cancel, index]
  );
  const next = useCallback(() => {
    setDirection(1);
    setIndex((current) => Math.min(current + 1, STEPS.length - 1));
  }, []);
  const back = useCallback(() => {
    cancel();
    setDirection(-1);
    setIndex((current) => Math.max(current - 1, 0));
  }, [cancel]);
  useEffect(() => cancel, [cancel]);
  return { back, direction, go, index, later, next };
}

/** The bar above the questions: back, progress, and skip on the early ones. */
function TopBar({
  index,
  onBack,
  onSkip,
}: {
  index: number;
  onBack: () => void;
  onSkip: () => void;
}) {
  const questions = index < QUESTIONS;
  const progress = useAnimatedStyle(() => ({
    width: withTiming(
      `${(Math.min(index + 1, QUESTIONS) / QUESTIONS) * 100}%`,
      { duration: 320, easing: Easing.out(Easing.cubic) }
    ),
  }));
  if (!questions) {
    return <View className="h-12" />;
  }
  return (
    <View className="h-12 flex-row items-center gap-3 px-4">
      {index > 0 ? (
        <IconButton
          icon={ChevronLeft}
          label="Back"
          onPress={onBack}
          size={20}
        />
      ) : (
        <View className="size-9" />
      )}
      <View
        accessibilityLabel={`Step ${index + 1} of ${QUESTIONS}`}
        accessibilityRole="progressbar"
        className="bg-foreground/8 h-1.5 flex-1 overflow-hidden rounded-full"
      >
        <Animated.View
          className="bg-primary h-full rounded-full"
          style={progress}
        />
      </View>
      {index < STEPS.indexOf("plan") ? (
        <Pressable
          accessibilityRole="button"
          className="h-9 justify-center px-1"
          hitSlop={8}
          onPress={onSkip}
        >
          <Text className="text-muted-foreground font-sans-medium text-[15px]">
            Skip
          </Text>
        </Pressable>
      ) : (
        <View className="size-9" />
      )}
    </View>
  );
}

/**
 * Onboarding (product spec §7.1, redesigned 15 Oct 2026): a few personal
 * questions, a plan and a pledge, a reminder, the account, Premium, then the
 * first round. The answers reach the server at the end, and the first round
 * follows without passing through an empty Today.
 */
export default function Onboarding() {
  const insets = useSafeAreaInsets();
  const { back, direction, go, index, later, next: forward } = useSteps();
  const [typed, setTyped] = useState<Answers>(EMPTY);
  const [built, setBuilt] = useState<Built>({ status: "working" });
  const step: Step = STEPS[index] ?? "name";
  const { data: session } = authClient.useSession();
  const signedIn = Boolean(session);
  const accountName = session ? displayName(session.user) : null;
  // A name the account already has (a sign-in provider's) is the default
  // until the learner types their own.
  const answers =
    typed.nameEdited || !accountName ? typed : { ...typed, name: accountName };

  // A learner who already has an account (signed in, then onboarding)
  // skips making one.
  useEffect(() => {
    if (step === "account" && signedIn) {
      forward();
    }
  }, [forward, signedIn, step]);

  const update = useCallback(
    (patch: Partial<Answers>) =>
      setTyped((current) => ({ ...current, ...patch })),
    []
  );

  useEffect(() => {
    setOnboardingActive(true);
    return () => setOnboardingActive(false);
  }, []);

  useEffect(() => {
    analytics.track("onboarding_step", { index, step });
  }, [index, step]);

  // Android back walks back through the questions, not out of onboarding.
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (step === "build") {
          return true;
        }
        if (index > 0) {
          back();
          return true;
        }
        return false;
      }
    );
    return () => subscription.remove();
  }, [back, index, step]);

  const build = async () => {
    setBuilt({ status: "working" });
    try {
      setBuilt(await finish(answers));
      await haptic.success();
    } catch {
      setBuilt({ status: "failed" });
    }
  };

  if (step === "premium") {
    return (
      <Animated.View className="flex-1" entering={FadeIn.duration(260)}>
        <Paywall
          from="onboarding"
          onClose={async () => {
            forward();
            await build();
          }}
        />
      </Animated.View>
    );
  }

  const name = answers.name.trim();
  const view =
    step === "build"
      ? buildStep(answers, built, build)
      : QUESTION_VIEWS[step]({
          answers,
          later,
          name,
          next: forward,
          pick: (patch) => {
            update(patch);
            later(forward, 280);
          },
          update,
        });
  const entering = (direction > 0 ? FadeInRight : FadeInLeft)
    .duration(300)
    .easing(Easing.out(Easing.cubic));

  return (
    <KeyboardAvoidingView behavior="padding" className="bg-background flex-1">
      <View
        className="flex-1"
        style={{ paddingBottom: insets.bottom + 12, paddingTop: insets.top }}
      >
        <TopBar
          index={index}
          onBack={back}
          onSkip={() => {
            update({ skipped: true });
            go(signedIn ? "premium" : "account");
          }}
        />
        <Animated.ScrollView
          contentContainerClassName="gap-7 px-5 pt-6 pb-6"
          entering={entering}
          key={step}
          keyboardShouldPersistTaps="handled"
        >
          {view.body}
        </Animated.ScrollView>
        {view.footer ? <View className="px-5 pt-2">{view.footer}</View> : null}
      </View>
    </KeyboardAvoidingView>
  );
}
