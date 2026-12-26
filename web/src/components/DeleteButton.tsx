import { useRef, useState } from "react";

const ARM_MS = 500; // a double tap lands well inside this

// Two-tap delete. Taps just after arming are ignored, so a double tap can't confirm its own warning.
export function DeleteButton({ label, disabled, onDelete }: { label: string; disabled: boolean; onDelete: () => void }) {
  const [armed, setArmed] = useState(false);
  const armedAt = useRef(0);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(e) => {
        if (!armed) {
          armedAt.current = e.timeStamp;
          setArmed(true);
        } else if (e.timeStamp - armedAt.current >= ARM_MS) onDelete();
        else armedAt.current = e.timeStamp; // still tapping fast
      }}
      onKeyDown={(e) => {
        if (e.repeat) e.preventDefault(); // a held Enter keeps clicking
      }}
      className="mt-4 min-h-11 self-center px-4 font-semibold text-alert"
    >
      {armed ? "Tap again to delete" : label}
    </button>
  );
}
