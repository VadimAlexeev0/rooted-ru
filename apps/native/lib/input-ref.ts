import type { Input } from "heroui-native";
import type { ComponentProps, RefObject } from "react";
import type { TextInputInstance } from "react-native";

/**
 * A ref for HeroUI's Input. HeroUI types its ref prop with React Native's
 * component type, which since 0.88 isn't the instance and has no focus();
 * what the ref holds is the text input instance, so type the ref as that
 * and hand it over here.
 */
export const inputRef = (ref: RefObject<TextInputInstance | null>) =>
  ref as unknown as ComponentProps<typeof Input>["ref"];
