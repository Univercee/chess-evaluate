interface SmallSwitchProps {
  label: string;
  isOn: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  /** Replaces the default side padding (px-3) */
  className?: string;
}

/** A small labelled on/off switch, across the sidebar's width */
export function SmallSwitch({ label, isOn, onChange, disabled = false, className = 'px-3' }: SmallSwitchProps) {
  return (
    <button
      role="switch"
      aria-checked={isOn}
      onClick={() => onChange(!isOn)}
      disabled={disabled}
      className={`w-full flex items-center justify-between gap-2 py-0.5 text-left text-xs text-gray-400 enabled:hover:text-white disabled:opacity-50 group ${className}`}
    >
      <span>{label}</span>
      <span
        className={`relative shrink-0 w-7 h-3.5 rounded-full transition-colors ${isOn ? 'bg-steel-blue' : 'bg-gray-600 group-enabled:group-hover:bg-gray-500/50'}`}
      >
        <span className={`absolute top-0.5 left-0.5 w-2.5 h-2.5 rounded-full bg-on-accent transition-transform ${isOn ? 'translate-x-3.5' : ''}`} />
      </span>
    </button>
  );
}
