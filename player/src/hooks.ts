import { useEffect, useState, useSyncExternalStore } from "react";
import { player } from "./lib/player";
import { library } from "./lib/library";

export const usePlayer = () => useSyncExternalStore(player.subscribe, player.getSnapshot);
export const useTime = () => useSyncExternalStore(player.subscribeTime, player.getTime);
export const useLibrary = () => useSyncExternalStore(library.subscribe, library.getSnapshot);

/** Cover object URL for a cover id; only loads once `enabled` (e.g. scrolled into view). */
export function useCover(id: string | undefined, enabled = true): string | undefined {
  const [url, setUrl] = useState<string | undefined>();
  useEffect(() => {
    let on = true;
    setUrl(undefined);
    if (id && enabled) {
      void library.coverUrl(id).then((u) => {
        if (on) setUrl(u);
      });
    }
    return () => {
      on = false;
    };
  }, [id, enabled]);
  return url;
}
