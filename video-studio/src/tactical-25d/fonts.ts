import { loadFont as loadInterFont } from '@remotion/google-fonts/Inter';
import { loadFont as loadNotoSansJpFont } from '@remotion/google-fonts/NotoSansJP';
import { useEffect, useState } from 'react';
import { continueRender, delayRender } from 'remotion';

export interface Loaded25DFonts {
  readonly displayFontFamily: string;
  readonly bodyFontFamily: string;
}

const FONT_LOAD_TIMEOUT_MS = 8000;

const FALLBACK_DISPLAY_FONT =
  '"Inter", "Noto Sans JP", system-ui, -apple-system, sans-serif';
const FALLBACK_BODY_FONT =
  '"Noto Sans JP", "Inter", system-ui, -apple-system, sans-serif';

const interFont = loadInterFont('normal', {
  weights: ['700', '800'],
  ignoreTooManyRequestsWarning: true,
});

const notoSansJpFont = loadNotoSansJpFont('normal', {
  weights: ['400', '700', '900'],
  ignoreTooManyRequestsWarning: true,
});

const LOADED_FONTS: Loaded25DFonts = {
  displayFontFamily: `${interFont.fontFamily}, ${FALLBACK_DISPLAY_FONT}`,
  bodyFontFamily: `${notoSansJpFont.fontFamily}, ${FALLBACK_BODY_FONT}`,
};

function waitWithTimeout(promise: Promise<unknown>, timeoutMs: number) {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    promise
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        clearTimeout(timer);
        resolve();
      });
  });
}

export function useTactical25DFonts(): Loaded25DFonts {
  const [handle] = useState(() => delayRender('Loading 2.5D fonts'));

  useEffect(() => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      continueRender(handle);
    };

    const loadAll = Promise.all([
      notoSansJpFont.waitUntilDone(),
      interFont.waitUntilDone(),
    ]);

    waitWithTimeout(loadAll, FONT_LOAD_TIMEOUT_MS).finally(finish);

    return finish;
  }, [handle]);

  return LOADED_FONTS;
}
