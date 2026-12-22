import React, { useEffect, useState } from 'react';
import { Icon, tabs } from './Operations';

const preferenceKey = 'melguard.appearance';
const choices = { host:'Follow Jira', system:'System', light:'Light', dark:'Dark' };

function readPreference() {
    try {
        const saved = localStorage.getItem(preferenceKey);
        if (Object.keys(choices).includes(saved)) return saved;
    } catch {
        // An embedded Jira frame may block persistent storage.
    }
    return 'host';
}

// Keep Jira's root attributes intact. Only the MELGuard subtree uses the override.
export function useAppearance() {
    const [preference, setPreference] = useState(readPreference);
    const [host, setHost] = useState(document.documentElement.dataset.colorMode);
    const [system, setSystem] = useState(() => window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    useEffect(() => {
        const media = window.matchMedia?.('(prefers-color-scheme: dark)');
        const sync = () => {
            setHost(document.documentElement.dataset.colorMode);
            setSystem(media?.matches);
        };
        const observer = new MutationObserver(sync);
        observer.observe(document.documentElement, { attributeFilter:['data-color-mode'] });
        media?.addEventListener('change',sync);
        sync();
        return () => {
            media?.removeEventListener('change',sync);
            observer.disconnect();
        };
    },[]);
    const fallback = system ? 'dark' : 'light';
    const mode = preference === 'host' ? (['light','dark'].includes(host) ? host : fallback)
        : preference === 'system' ? fallback : preference;
    function choose(value) {
        setPreference(value);
        try { localStorage.setItem(preferenceKey,value); } catch { /* Session-only fallback. */ }
    }
    return { mode, preference, choose };
}

// Dismiss contextual controls on Escape, outside interaction or focus leaving the menu.
export function Menu({ label, children }) {
    const id = React.useId();
    const trigger = React.useRef(null);
    const panel = React.useRef(null);
    const [open,setOpen] = useState(false);
    useEffect(() => {
        if (!open) return;
        const dismiss = event => {
            if (!panel.current?.contains(event.target) && !trigger.current?.contains(event.target)) setOpen(false);
        };
        const escape = event => {
            if (event.key === 'Escape') {
                setOpen(false);
                trigger.current?.focus();
            }
        };
        document.addEventListener('pointerdown',dismiss);
        document.addEventListener('focusin',dismiss);
        document.addEventListener('keydown',escape);
        return () => {
            document.removeEventListener('pointerdown',dismiss);
            document.removeEventListener('focusin',dismiss);
            document.removeEventListener('keydown',escape);
        };
    },[open]);
    return <div className="contextMenu">
        <button ref={trigger} aria-label={label} title={label} aria-expanded={open} aria-controls={id}
            onClick={()=>setOpen(!open)}>•••</button>
        {open && <div className="menuPanel" ref={panel} id={id} onClick={e=>{
            if (e.target.closest('button')) setOpen(false);
        }}>{children}</div>}
    </div>;
}

export function Appearance({ mode, preference, choose }) {
    const next = mode === 'dark' ? 'light' : 'dark';
    const label = 'Switch to '+next+' mode';
    return <div className="appearance">
        <button title={label} aria-label={label} onClick={()=>choose(next)}>
            <Icon name={next === 'light' ? 'Sun' : 'Moon'} size={19}/>
        </button>
        <Menu label="Theme preferences">
            {Object.entries(choices).map(([key,text])=><button key={key} aria-pressed={preference===key}
                onClick={()=>choose(key)}>{text}</button>)}
        </Menu>
    </div>;
}

const groups = { Workspace:tabs.slice(0,2), Maintenance:tabs.slice(2,5),
    Planning:tabs.slice(5,7), Intelligence:tabs.slice(7) };

export function Navigation({ tab, busy, navigate, compact }) {
    const [closed,setClosed] = useState([]);
    // A cross-page action (for example, opening the planner from a deadline)
    // must also reveal the destination in the navigation.
    useEffect(()=>{
        setClosed(old=>old.filter(group=>!groups[group].includes(tab)));
        const active = document.querySelector('.mg nav [aria-current]');
        active?.scrollIntoView?.({block:'nearest',inline:'nearest'});
    },[tab]);
    return <nav aria-label="MELGuard views">
        {Object.entries(groups).map(([group,names])=>{
            const expanded = compact || !closed.includes(group);
            return <div key={group} className="navGroup" data-expanded={expanded}>
                {!compact && <button className="groupLabel" aria-expanded={expanded}
                    onClick={()=>setClosed(expanded ? [...closed,group] : closed.filter(item=>item!==group))}>
                    {group}<Icon name="Next" size={13}/>
                </button>}
                {names.map(name=><button key={name} className="destination" aria-label={name}
                    title={compact ? name : undefined} aria-current={tab===name ? 'page' : undefined}
                    disabled={busy} onClick={()=>navigate(name)}>
                    <Icon name={name}/><span>{name}</span>
                </button>)}
            </div>;
        })}
    </nav>;
}
