import {useState, type ReactNode} from 'react';
export default function SettingsGroup({title, status, initiallyOpen = false, children}: {title: string; status?: string; initiallyOpen?: boolean; children: ReactNode}) {
  const [open, setOpen] = useState(initiallyOpen);
  return <details className="settings-group panel" open={open} onToggle={e => setOpen(e.currentTarget.open)}><summary><strong>{title}</strong>{status && <small>{status}</small>}</summary><div className="settings-group-body">{children}</div></details>;
}
