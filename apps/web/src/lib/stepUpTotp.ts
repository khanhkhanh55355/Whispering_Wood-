export interface StepUpTotpRequest {
  resolve: (code: string) => void;
  reject: (error: Error) => void;
}

export async function requestStepUpTotp(): Promise<string | undefined> {
  if (typeof window === 'undefined') return undefined;
  return new Promise<string>((resolve, reject) => {
    window.dispatchEvent(
      new CustomEvent<StepUpTotpRequest>('ww:step-up-totp', {
        detail: { resolve, reject },
      }),
    );
  });
}
