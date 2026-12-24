import { type LucideIcon, MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import type { Theme } from "./theme";

export const THEME_ICONS: Record<Theme, LucideIcon> = { system: MonitorIcon, light: SunIcon, dark: MoonIcon };
