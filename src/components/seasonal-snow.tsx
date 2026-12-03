"use client";

import { useSyncExternalStore } from "react";

const snowEndsAt = Date.parse("2027-01-08T00:00:00+04:00");
const flakes = Array.from({ length: 28 }, (_, index) => ({
  left: `${(index * 37 + 3) % 100}%`,
  width: `${2 + index % 4}px`,
  animationDuration: `${11 + index % 9}s`,
  animationDelay: `-${(index * 7) % 17}s`,
  opacity: (3 + index % 4) / 10,
}));

function subscribe(update: () => void) {
  function schedule() {
    const remaining = snowEndsAt - Date.now();
    if (remaining > 0) timer = window.setTimeout(refresh, Math.min(remaining, 2_147_483_647));
  }

  function refresh() {
    window.clearTimeout(timer);
    update();
    schedule();
  }

  let timer: number | undefined;
  schedule();
  document.addEventListener("visibilitychange", refresh);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", refresh);
  };
}

export function SeasonalSnow() {
  const active = useSyncExternalStore(subscribe, () => Date.now() < snowEndsAt, () => false);
  if (!active) return null;

  return (
    <div className="seasonal-snow" aria-hidden="true">
      {flakes.map((style, index) => <span key={index} style={style} />)}
    </div>
  );
}
