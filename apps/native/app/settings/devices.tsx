import { Devices } from "@/components/devices";
import { Screen } from "@/components/ui/screen";

/** Where this account is signed in (spec §7.8). */
export default function DevicesScreen() {
  return (
    <Screen back title="Devices">
      <Devices />
    </Screen>
  );
}
