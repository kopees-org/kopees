import React, { useEffect, useRef, useState } from 'react';
import { IconCheck, IconCopy } from './icons';
import './connectPage.css';

export function CopyButton({ text, label, className = 'connect-copy', name = 'Copy' }: { text: string; label: string; className?: string; /** The words on the button. */ name?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      className={className}
      aria-label={copied ? 'Copied' : label}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
      <span>{copied ? 'Copied' : name}</span>
    </button>
  );
}

/** Code to copy, on Integrations' setup pages. */
export function CodeBlock({ code, label }: { code: string; label: string }) {
  return (
    <div className="connect-code">
      <pre translate="no" tabIndex={0} aria-label={label.replace(/^Copy /, '')}>
        <code>{code}</code>
      </pre>
      <CopyButton text={code} label={label} />
    </div>
  );
}
