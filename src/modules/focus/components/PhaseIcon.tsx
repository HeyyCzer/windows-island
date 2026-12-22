import { CoffeeIcon, type LucideProps, TargetIcon } from "lucide-react";
import type { FocusState } from "../types";

/** A target while focusing, a cup of coffee on a break. */
export function PhaseIcon({ phase, ...props }: LucideProps & { phase: FocusState["phase"] }) {
	const Icon = phase === "break" ? CoffeeIcon : TargetIcon;
	return <Icon {...props} />;
}
