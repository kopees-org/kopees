import React, { useId, useState } from 'react';
import {
  BrandIconAndroid,
  BrandIconExpo,
  BrandIconFlutter,
  BrandIconReact,
  BrandIconSwift,
  BrandIconWeb,
  type BrandIconProps,
} from './BrandIcons';
import { IconCheck } from './icons';
import { saveSdk } from './sdkSetup';
import { RegionChoice, useRegions } from './RegionChoice';
import {
  openWorkspaceNext,
  updateWorkspace,
  type Region,
  type AppPlatform,
  type UseCase,
  type WorkspaceUpdateBody,
} from './apiConfig';

export type SetupDestination = 'templates' | 'studio' | 'connect';

const PLATFORM_OPTIONS: Array<{
  id: AppPlatform;
  label: string;
  Logo: React.FC<BrandIconProps>;
  badge?: string;
}> = [
  { id: 'expo', label: 'Expo', Logo: BrandIconExpo },
  { id: 'react-native', label: 'React Native', Logo: BrandIconReact },
  { id: 'ios', label: 'iOS · Swift', Logo: BrandIconSwift },
  { id: 'android', label: 'Android · Kotlin', Logo: BrandIconAndroid },
  { id: 'flutter', label: 'Flutter', Logo: BrandIconFlutter, badge: 'Planned' },
  { id: 'web', label: 'Web', Logo: BrandIconWeb, badge: 'Planned' },
];

const USE_CASE_OPTIONS: Array<{ id: UseCase; label: string; hint: string }> = [
  { id: 'onboarding', label: 'Onboarding flow', hint: 'Welcome, quiz, personalization' },
  { id: 'feature-tour', label: 'Feature tour', hint: "Show what's new" },
  { id: 'survey', label: 'Survey', hint: 'Ask questions, collect answers' },
  { id: 'other', label: 'Something else', hint: 'Start from a blank canvas' },
];

const START_OPTIONS: Array<{ id: SetupDestination; label: string; hint: string }> = [
  { id: 'templates', label: 'Start from a template', hint: 'Pick a finished flow and make it yours' },
  { id: 'studio', label: 'Open the editor', hint: 'Build your first screen from scratch' },
  { id: 'connect', label: 'Connect my app first', hint: 'Install the SDK and see it go live' },
];

export interface WorkspaceSetupProps {
  workspaceId: string;
  initialName: string;
  userName: string | null;
  /** The workspace was just named, so start with the app. */
  named?: boolean;
  /** Called after setup is saved (or skipped), with where to go next. */
  onDone: (destination: SetupDestination) => void;
  /** Saves the setup; replaceable in tests. */
  save?: (id: string, body: WorkspaceUpdateBody) => ReturnType<typeof updateWorkspace>;
}

/**
 * First-run setup after a new sign-in: name the workspace, describe the app, pick where to
 * start. Every step can be skipped; nothing here is required to use Studio.
 */
export function WorkspaceSetup({ workspaceId, initialName, userName, named = false, onDone, save = updateWorkspace }: WorkspaceSetupProps) {
  const [step, setStep] = useState<0 | 1 | 2>(named ? 1 : 0);
  const [name, setName] = useState(initialName);
  const [region, setRegion] = useState<Region | null>(null);
  const regions = useRegions();
  const [appName, setAppName] = useState('');
  const [platforms, setPlatforms] = useState<AppPlatform[]>([]);
  const [useCase, setUseCase] = useState<UseCase | null>(null);
  const [destination, setDestination] = useState<SetupDestination>('templates');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = useId();

  const finish = async (body: WorkspaceUpdateBody, next: SetupDestination) => {
    setBusy(true);
    setError(null);
    const result = await save(workspaceId, region ? { ...body, region } : body);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (result.workspaceId && result.workspaceId !== workspaceId) openWorkspaceNext(result.workspaceId);
    onDone(next);
  };

  const submitAll = () => {
    // Connect app then opens with the right code.
    const first = platforms[0];
    if (first) saveSdk(first === 'ios' || first === 'android' ? first : 'react-native');
    void finish(
      {
        name: name.trim() || initialName,
        setup: { appName: appName.trim(), platforms, useCase },
        onboarded: true,
      },
      destination,
    );
  };

  const togglePlatform = (id: AppPlatform) =>
    setPlatforms((current) => (current.includes(id) ? current.filter((p) => p !== id) : [...current, id]));

  const firstName = userName?.split(' ')[0];

  return (
    <main className="auth-screen">
      <section className="auth-card setup-card" aria-labelledby={`${ids}-title`}>
        <ol className="setup-progress" aria-label={`Step ${step + 1} of 3`}>
          {[0, 1, 2].map((i) => (
            <li key={i} className={i <= step ? 'is-done' : ''} aria-current={i === step ? 'step' : undefined} />
          ))}
        </ol>

        <form
          className="setup-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (step < 2) setStep((s) => (s + 1) as 0 | 1 | 2);
            else submitAll();
          }}
        >
          {step === 0 && (
            <>
              <h1 id={`${ids}-title`}>{firstName ? `Welcome, ${firstName}` : 'Welcome to Kopees'}</h1>
              <p className="auth-sub">Let's set up your workspace. It holds your flows, API keys and connected apps.</p>
              <label className="setup-label" htmlFor={`${ids}-ws`}>
                Workspace name
              </label>
              <input
                id={`${ids}-ws`}
                className="setup-input"
                value={name}
                maxLength={80}
                autoFocus
                autoComplete="organization"
                onChange={(e) => setName(e.target.value)}
              />
              <p className="setup-hint">Your company or team name works well. You can change it later.</p>
              <RegionChoice regions={regions} value={region} onChange={setRegion} />
            </>
          )}

          {step === 1 && (
            <>
              <h1 id={`${ids}-title`}>Tell us about your app</h1>
              <p className="auth-sub">We'll tailor templates and setup steps to it.</p>
              <label className="setup-label" htmlFor={`${ids}-app`}>
                App name
              </label>
              <input
                id={`${ids}-app`}
                className="setup-input"
                value={appName}
                maxLength={80}
                placeholder="e.g. Focus"
                autoFocus
                onChange={(e) => setAppName(e.target.value)}
              />

              <fieldset className="setup-fieldset">
                <legend className="setup-label">Built with</legend>
                <p className="setup-hint setup-hint-top">Pick all that apply. More platforms are on the way.</p>
                <div className="platform-grid">
                  {PLATFORM_OPTIONS.map(({ id, label, Logo, badge }) => {
                    const selected = platforms.includes(id);
                    const upcoming = Boolean(badge);
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`platform-card${upcoming ? ' is-upcoming' : ''}`}
                        aria-pressed={upcoming ? undefined : selected}
                        disabled={upcoming}
                        aria-label={upcoming ? `${label}, ${badge}` : label}
                        onClick={() => togglePlatform(id)}
                      >
                        {!upcoming && (
                          <span className="platform-check" aria-hidden="true">
                            {selected && <IconCheck size={11} />}
                          </span>
                        )}
                        <Logo size={28} className="platform-logo" />
                        <span className="platform-name">{label}</span>
                        {upcoming && <span className="platform-badge">{badge}</span>}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset className="setup-fieldset">
                <legend className="setup-label">What will you build first?</legend>
                <div className="setup-options">
                  {USE_CASE_OPTIONS.map((option) => (
                    <label key={option.id} className="setup-option">
                      <input
                        type="radio"
                        name={`${ids}-use`}
                        value={option.id}
                        checked={useCase === option.id}
                        onChange={() => setUseCase(option.id)}
                      />
                      <span className="setup-option-text">
                        <strong>{option.label}</strong>
                        <span>{option.hint}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </>
          )}

          {step === 2 && (
            <>
              <h1 id={`${ids}-title`}>Where do you want to start?</h1>
              <p className="auth-sub">You can do all three; this is just the first stop.</p>
              <fieldset className="setup-fieldset">
                <legend className="sr-only">Start</legend>
                <div className="setup-options">
                  {START_OPTIONS.map((option) => (
                    <label key={option.id} className="setup-option">
                      <input
                        type="radio"
                        name={`${ids}-start`}
                        value={option.id}
                        checked={destination === option.id}
                        onChange={() => setDestination(option.id)}
                      />
                      <span className="setup-option-text">
                        <strong>{option.label}</strong>
                        <span>{option.hint}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </>
          )}

          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}

          <div className="setup-actions">
            {step > 0 ? (
              <button type="button" className="setup-back" onClick={() => setStep((s) => (s - 1) as 0 | 1 | 2)}>
                Back
              </button>
            ) : (
              <span />
            )}
            <button type="submit" className="setup-next" disabled={busy || (step === 0 && !name.trim())}>
              {step < 2 ? 'Continue' : busy ? 'Setting up…' : 'Finish setup'}
            </button>
          </div>
        </form>

        <button
          type="button"
          className="auth-link setup-skip"
          disabled={busy}
          onClick={() => void finish({ onboarded: true }, 'templates')}
        >
          Skip setup
        </button>
      </section>
    </main>
  );
}
