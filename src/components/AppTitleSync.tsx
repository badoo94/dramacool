import { useEffect } from "react";
import { DEFAULT_APP_NAME, useAppName } from "@/lib/app-name";

/** Keeps the browser tab title on the app name chosen in the admin console. */
export function AppTitleSync() {
  const name = useAppName();
  useEffect(() => {
    if (name === DEFAULT_APP_NAME) return;
    const apply = () => {
      if (document.title.includes(DEFAULT_APP_NAME)) document.title = document.title.split(DEFAULT_APP_NAME).join(name);
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [name]);
  return null;
}
