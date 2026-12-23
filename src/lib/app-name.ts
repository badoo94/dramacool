import { useQuery } from "@tanstack/react-query";
import { settingsQuery } from "./settings";

/** Name used until the administrator sets one in the console. */
export const DEFAULT_APP_NAME = "Afro Drama Hub";

/** App name chosen in the admin console; every screen reads it from here. */
export function useAppName(): string {
  const { data } = useQuery(settingsQuery);
  return data?.app_name?.trim() || DEFAULT_APP_NAME;
}
