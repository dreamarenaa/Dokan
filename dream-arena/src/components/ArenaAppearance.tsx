import React, { useEffect, useState } from 'react';
import { Palette, Sun, Moon, Monitor, Snowflake } from 'lucide-react';

type ColorMode = 'auto' | 'light' | 'dark';
type Style = 'test' | 'sport';
type Settings = { mode: ColorMode; style: Style; snow: boolean };
const defaults: Settings = { mode: 'auto', style: 'sport', snow: true };
const storageKey = 'dream-arena-appearance-v1';

function readSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return {
      mode: ['auto', 'light', 'dark'].includes(saved.mode) ? saved.mode : defaults.mode,
      style: ['test', 'sport'].includes(saved.style) ? saved.style : defaults.style,
      snow: typeof saved.snow === 'boolean' ? saved.snow : defaults.snow
    };
  } catch { return defaults; }
}

export function localTheme(hour: number): 'light' | 'dark' {
  return hour >= 7 && hour < 19 ? 'light' : 'dark';
}

export function ArenaAppearance() {
  const [settings, setSettings] = useState<Settings>(readSettings);
  const [hour, setHour] = useState(() => new Date().getHours());
  const [open, setOpen] = useState(false);
  const theme = settings.mode === 'auto' ? localTheme(hour) : settings.mode;

  useEffect(() => {
    const timer = window.setInterval(() => setHour(new Date().getHours()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.arenaStyle = settings.style;
    document.documentElement.dataset.snow = settings.snow ? 'on' : 'off';
    try { localStorage.setItem(storageKey, JSON.stringify(settings)); } catch {}
  }, [theme, settings]);

  return (
    <div className="relative shrink-0">
      <button type="button" className="appearance-trigger" aria-label="Appearance settings"
        aria-expanded={open} aria-controls="arena-appearance-panel" onClick={() => setOpen(!open)}>
        <Palette size={18} />
      </button>
      {open && (
        <div id="arena-appearance-panel" className="appearance-panel" role="dialog" aria-label="Appearance settings">
          <div className="flex items-center justify-between gap-4">
            <strong>Appearance</strong>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close appearance settings">Close</button>
          </div>
          <div className="appearance-label">Christmas style</div>
          <div className="appearance-options">
            {(['test', 'sport'] as const).map(style => (
              <button key={style} type="button" aria-pressed={settings.style === style}
                onClick={() => setSettings(s => ({ ...s, style }))}>
                {style === 'test' ? 'Test' : 'Super Sport'}
              </button>
            ))}
          </div>
          <div className="appearance-label">Color mode</div>
          <div className="appearance-options">
            {([{ id: 'auto', icon: Monitor }, { id: 'light', icon: Sun }, { id: 'dark', icon: Moon }] as const).map(({ id, icon: Icon }) => (
              <button key={id} type="button" aria-pressed={settings.mode === id}
                onClick={() => setSettings(s => ({ ...s, mode: id }))}>
                <Icon size={15} />{id === 'auto' ? 'Auto' : id === 'light' ? 'Light' : 'Dark'}
              </button>
            ))}
          </div>
          <p className="appearance-hint">Auto uses your local time, 07:00–19:00 for daylight.</p>
          <button type="button" className="appearance-snow" aria-pressed={settings.snow}
            onClick={() => setSettings(s => ({ ...s, snow: !s.snow }))}>
            <Snowflake size={16} /> Snow <span>{settings.snow ? 'On' : 'Off'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
