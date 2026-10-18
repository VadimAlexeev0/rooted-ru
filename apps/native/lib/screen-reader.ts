import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** Whether VoiceOver or TalkBack is on, kept current as it changes. */
export function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    const read = async () => {
      const enabled = await AccessibilityInfo.isScreenReaderEnabled();
      if (live) {
        setOn(enabled);
      }
    };
    void read();
    const sub = AccessibilityInfo.addEventListener(
      "screenReaderChanged",
      setOn
    );
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return on;
}
