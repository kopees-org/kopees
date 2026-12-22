/**
 * Calls into the host app. An error there must not leave a person stuck in onboarding.
 * There's no time limit on permissions: the system dialog waits as long as the person does.
 */

export async function askPermission<T extends string>(
  ask: ((type: T) => Promise<'granted' | 'denied'>) | undefined,
  type: T,
): Promise<'granted' | 'denied'> {
  try {
    return (await ask?.(type)) === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

/** Runs something optional, such as haptics, and ignores its errors. */
export function attempt(run: () => unknown): void {
  try {
    const result = run();
    if (result instanceof Promise) result.catch(() => {});
  } catch {
    // Optional by definition.
  }
}
